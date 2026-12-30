package cn.shishan.gateway;

import org.springframework.cloud.gateway.filter.*;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.*;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;
import reactor.core.publisher.SignalType;
import java.time.Duration;
import java.util.*;

@RestController
class Monitor implements GlobalFilter,Ordered {
    record Sample(long time,String id,String service,String route,long ms,int status,String protection,String authMs){}
    final ArrayDeque<Sample> history=new ArrayDeque<>();
    final ArrayDeque<Sample> incidents=new ArrayDeque<>();
    boolean interrupted;
    final WebClient identity=WebClient.create("http://127.0.0.1:18081");
    public int getOrder(){return -90;}
    public Mono<Void> filter(ServerWebExchange exchange,GatewayFilterChain chain){
        var req=exchange.getRequest();
        String path=req.getPath().value();
        if(path.startsWith("/ws/"))return chain.filter(exchange);
        String service=path.split("/",3)[1];
        String route=req.getMethod()+" "+path.replaceAll("/[0-9]+(?=/|$)","/{id}");
        if(route.length()>100)route=route.substring(0,100);
        final String name=route,id=UUID.randomUUID().toString();
        long start=System.nanoTime();
        var next=exchange.mutate().request(req.mutate().headers(h->h.set("X-Request-Id",id)).build()).build();
        next.getResponse().getHeaders().set("X-Request-Id",id);
        return chain.filter(next).doFinally(signal->{
            var response=next.getResponse();
            int code=signal==SignalType.ON_ERROR?500:signal==SignalType.CANCEL?499:
                response.getStatusCode()==null?200:response.getStatusCode().value();
            String reason=next.getAttributeOrDefault("ss.block","");
            String auth=response.getHeaders().getFirst("X-Identity-Ms");
            record(new Sample(System.currentTimeMillis(),id,service,name,(System.nanoTime()-start)/1000000,code,reason,auth));
        });
    }
    synchronized void record(Sample s){
        history.addLast(s);
        while(history.size()>8192||!history.isEmpty()&&history.getFirst().time<s.time-300000)history.removeFirst();
        if(!s.service.equals("recommend"))return;
        boolean failed=s.status>=500||!s.protection.isEmpty();
        if(failed||interrupted&&s.status<400){
            incidents.addFirst(s);if(incidents.size()>30)incidents.removeLast();
            interrupted=failed;
        }
    }
    Map<String,Object> describe(List<Sample> rows){
        long[] times=rows.stream().mapToLong(Sample::ms).sorted().toArray();
        return Map.of("requests",rows.size(),"errors",rows.stream().filter(s->s.status>=500).count(),
            "blocked",rows.stream().filter(s->!s.protection.isEmpty()).count(),
            "p95",times.length==0?0:times[(int)Math.ceil(.95*times.length)-1],
            "mean",Math.round(Arrays.stream(times).average().orElse(0)));
    }
    Map<String,Object> report(){
        List<Sample> rows,alerts;
        synchronized(this){rows=new ArrayList<>(history);alerts=new ArrayList<>(incidents);}
        long now=System.currentTimeMillis();
        rows.removeIf(r->r.time<now-300000);
        var targets=new LinkedHashMap<String,Object>();
        for(String key:List.of("account","arena","recommend"))
            targets.put(key,describe(rows.stream().filter(r->r.service.equals(key)).toList()));
        var trend=new ArrayList<Map<String,Object>>();
        for(int i=5;i>0;i--){
            long begin=now-i*60000;
            trend.add(describe(rows.stream().filter(s->s.time>=begin&&s.time<begin+60000).toList()));
        }
        Collections.reverse(rows);
        return Map.of("total",describe(rows),"services",targets,"trend",trend,"history",alerts,"time",now,
            "recent",rows.stream().filter(s->!s.route.contains("/telemetry")&&!s.route.contains("/registry")).limit(24).toList());
    }
    @GetMapping("/monitor/traffic")
    Mono<Map<String,Object>> traffic(@RequestHeader(value="Cookie",defaultValue="") String cookie){
        if(cookie.isBlank())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return identity.get().uri("/account/me").header("Cookie",cookie).exchangeToMono(response->{
            if(!response.statusCode().is2xxSuccessful())return Mono.<Map<String,Object>>error(new ResponseStatusException(HttpStatus.UNAUTHORIZED));
            return response.bodyToMono(Map.class).map(profile->{
                if(!"ADMIN".equals(profile.get("role")))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
                return report();
            });
        }).timeout(Duration.ofSeconds(3));
    }
}
