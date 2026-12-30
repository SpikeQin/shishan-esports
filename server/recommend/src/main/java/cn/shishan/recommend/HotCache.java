package cn.shishan.recommend;

import com.rabbitmq.client.ConnectionFactory;
import io.lettuce.core.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.*;
import java.util.function.Supplier;

/** Only the public list is shared. No sessions, account data or personal feeds enter Redis. */
@Component
class HotCache {
    private RedisClient redis;
    private io.lettuce.core.api.StatefulRedisConnection<String,String> cache;
    private com.rabbitmq.client.Connection broker;
    private final String key;
    private final boolean useRedis,useBroker;
    private final java.util.concurrent.atomic.LongAdder hits=new java.util.concurrent.atomic.LongAdder(),
       misses=new java.util.concurrent.atomic.LongAdder(),invalidations=new java.util.concurrent.atomic.LongAdder(),
       consumed=new java.util.concurrent.atomic.LongAdder(),fallback=new java.util.concurrent.atomic.LongAdder();
    Map<String,Object> stats(){
        boolean available=false;
        try{available=cache!=null&&cache.isOpen()&&"PONG".equals(cache.sync().ping());}catch(RedisException ignored){}
        return Map.of("redis",Map.of("enabled",useRedis,"connected",available,"hits",hits.sum(),
            "misses",misses.sum(),"invalidations",invalidations.sum(),"fallback",fallback.sum()),
            "consumer",Map.of("enabled",useBroker,"connected",broker!=null&&broker.isOpen(),"consumed",consumed.sum()));
    }
    HotCache(@Value("${SS_SCHEMA:shishan_arena}") String schema,@Value("${SS_REDIS_URI:}") String uri,@Value("${SS_AMQP_URI:}") String mq){
        useRedis=!uri.isBlank();useBroker=!mq.isBlank();
        key=schema+":hot";
        if(!uri.isBlank())try{
            var config=RedisURI.create(uri);config.setTimeout(Duration.ofMillis(350));
            redis=RedisClient.create(config);cache=redis.connect();
            invalidate();
        }catch(Exception offline){System.err.println("Redis unavailable, reading rankings directly");}
        if(!mq.isBlank())try{
            var config=new ConnectionFactory();
            config.setUri(mq);config.setConnectionTimeout(1200);
            broker=config.newConnection();
            var channel=broker.createChannel();
            String queue=schema+".results";
            channel.queueDeclare(queue,true,false,false,null);
            channel.basicConsume(queue,false,(tag,msg)->{
                invalidate();
                channel.basicAck(msg.getEnvelope().getDeliveryTag(),false);
                consumed.increment();
            },tag->{});
        }catch(Exception offline){System.err.println("RabbitMQ unavailable, using expiry");}
    }
    void invalidate(){
        if(cache!=null&&cache.isOpen()){invalidations.increment();cache.async().del(key);}
    }
    List<String> read(Supplier<List<String>> compute){
        if(cache==null||!cache.isOpen()){fallback.increment();return compute.get();}
        try{
            String hit=cache.sync().get(key);
            if(hit!=null&&!hit.isBlank()){hits.increment();return List.of(hit.split(","));}
            misses.increment();
        }catch(RedisException offline){fallback.increment();return compute.get();}
        var value=compute.get();
        cache.async().setex(key,10,String.join(",",value));
        return value;
    }
    @PreDestroy void stop(){
        if(broker!=null)broker.abort();
        if(cache!=null)cache.close();
        if(redis!=null)redis.shutdown();
    }
}
