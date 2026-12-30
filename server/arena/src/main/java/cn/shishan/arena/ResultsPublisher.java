package cn.shishan.arena;

import com.rabbitmq.client.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import jakarta.annotation.PreDestroy;

/** Optional downstream notification. Match results and WebSocket updates never depend on RabbitMQ. */
@Component
class ResultsPublisher {
    @Value("${SS_AMQP_URI:}") private String uri;
    @Value("${SS_SCHEMA:shishan_arena}") private String schema;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile Connection connection;
    private final java.util.concurrent.atomic.LongAdder published=new java.util.concurrent.atomic.LongAdder(),failed=new java.util.concurrent.atomic.LongAdder();
    java.util.Map<String,Object> stats(){
        return java.util.Map.of("enabled",!uri.isBlank(),"connected",connection!=null&&connection.isOpen(),"sent",published.sum(),"failed",failed.sum());
    }
    private Channel channel;
    @TransactionalEventListener
    public void after(LiveScores.Changed change){
        if(uri.isBlank()||!"FINISHED".equals(change.match().get("status")))return;
        worker.execute(()->publish(change.id()));
    }
    private void publish(long match){
        try{
            if(connection==null||!connection.isOpen()){
                var config=new ConnectionFactory();
                config.setUri(uri);config.setConnectionTimeout(1200);
                connection=config.newConnection();
            }
            if(channel==null||!channel.isOpen()){
                channel=connection.createChannel();
                channel.confirmSelect();
                channel.queueDeclare(schema+".results",true,false,false,null);
            }
            channel.basicPublish("",schema+".results",MessageProperties.PERSISTENT_TEXT_PLAIN,
                Long.toString(match).getBytes(StandardCharsets.UTF_8));
            channel.waitForConfirmsOrDie(3000);
            published.increment();
        }catch(Exception ex){failed.increment();System.err.println("RabbitMQ unavailable, refreshing via cache expiry");}
    }
    @PreDestroy void stop(){
        worker.shutdownNow();
        if(connection!=null)connection.abort();
    }
}
