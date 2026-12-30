package cn.shishan.arena;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.discovery.DiscoveryClient;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
class RegistryController {
    private final Store store;
    private final DiscoveryClient discovery;
    private final boolean enabled;
    private final ResultsPublisher publisher;
    @GetMapping("/arena/telemetry")
    Map<String,Object> publisher(){
        store.uid("ADMIN");
        return publisher.stats();
    }
    RegistryController(Store store, DiscoveryClient discovery, ResultsPublisher publisher,
                       @Value("${spring.cloud.nacos.discovery.enabled:false}") boolean enabled) {
        this.store=store;this.publisher=publisher;
        this.discovery=discovery;
        this.enabled=enabled;
    }

    @GetMapping("/arena/registry")
    Map<String,Object> status(){
        store.uid("ADMIN");
        Map<String,Integer> counts=new LinkedHashMap<>();
        if(enabled){
            for(String name:List.of("ss-gateway","ss-account","ss-arena","ss-recommend")){
                counts.put(name,discovery.getInstances(name).size());
            }
        }
        Map<String,String> health=new LinkedHashMap<>();
        var factory=new org.springframework.http.client.SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(300);factory.setReadTimeout(400);
        var client=org.springframework.web.client.RestClient.builder().requestFactory(factory).build();
        int port=18080;
        for(String name:List.of("gateway","account","arena","recommend")){
            try{
                var result=client.get().uri("http://127.0.0.1:"+port+"/actuator/health").retrieve().body(Map.class);
                health.put(name,String.valueOf(result.get("status")));
            }catch(Exception offline){health.put(name,"DOWN");}
            port++;
        }
        return Map.of("enabled",enabled,"instances",counts,"health",health);
    }
}
