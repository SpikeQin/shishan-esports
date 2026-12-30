package cn.shishan.gateway;

import com.alibaba.csp.sentinel.*;
import com.alibaba.csp.sentinel.slots.block.*;
import com.alibaba.csp.sentinel.slots.block.flow.*;
import com.alibaba.csp.sentinel.slots.block.degrade.*;
import org.springframework.cloud.gateway.filter.*;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Mono;
import java.util.List;

@Component
class Traffic implements GlobalFilter {
    Traffic(){
        var flow=new FlowRule("recommend");
        flow.setGrade(RuleConstant.FLOW_GRADE_QPS);flow.setCount(150);
        FlowRuleManager.loadRules(List.of(flow));
        var fuse=new DegradeRule("recommend");
        fuse.setGrade(RuleConstant.DEGRADE_GRADE_EXCEPTION_RATIO);
        fuse.setCount(0.6);fuse.setTimeWindow(8);fuse.setMinRequestAmount(10);fuse.setStatIntervalMs(10000);
        DegradeRuleManager.loadRules(List.of(fuse));
    }
    public Mono<Void> filter(ServerWebExchange exchange,GatewayFilterChain chain){
        if(!exchange.getRequest().getPath().value().startsWith("/recommend/"))return chain.filter(exchange);
        try{
            AsyncEntry entry=SphU.asyncEntry("recommend");
            return chain.filter(exchange).doOnError(e->Tracer.traceEntry(e,entry))
                .doOnSuccess(v->{
                    var status=exchange.getResponse().getStatusCode();
                    if(status!=null&&status.is5xxServerError())Tracer.traceEntry(new IllegalStateException("service unavailable"),entry);
                }).doFinally(signal->entry.exit());
        }catch(BlockException blocked){
            exchange.getAttributes().put("ss.block",blocked instanceof FlowException?"限流":"熔断");
            exchange.getResponse().setStatusCode(blocked instanceof FlowException?HttpStatus.TOO_MANY_REQUESTS:HttpStatus.SERVICE_UNAVAILABLE);
            return exchange.getResponse().setComplete();
        }
    }
}
