package cn.shishan.arena;

import java.util.concurrent.*;
import java.util.*;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import com.fasterxml.jackson.databind.ObjectMapper;

@Configuration
@EnableWebSocket
class LiveScores extends TextWebSocketHandler implements WebSocketConfigurer {
    private final Set<WebSocketSession> sessions=ConcurrentHashMap.newKeySet();
    private final ObjectMapper json;
    LiveScores(ObjectMapper json){this.json=json;}
    record Changed(long id,Map<String,Object> match){}
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry){
        registry.addHandler(this,"/ws/matches/*","/ws/events/*").setAllowedOriginPatterns("http://127.0.0.1:*","http://localhost:*");
    }
    @Override public void afterConnectionEstablished(WebSocketSession session){sessions.add(session);}
    @Override public void afterConnectionClosed(WebSocketSession session,CloseStatus status){sessions.remove(session);}
    @TransactionalEventListener
    public void broadcast(Changed change) throws Exception {
        var frame=new TextMessage(json.writeValueAsString(change.match));
        for(var socket:sessions){
            String path=socket.getUri().getPath();
            if(!path.equals("/ws/matches/"+change.id)&&!path.equals("/ws/events/"+change.match.get("event_id")))continue;
            try{synchronized(socket){if(socket.isOpen())socket.sendMessage(frame);}}
            catch(Exception ignored){sessions.remove(socket);}
        }
    }
}
