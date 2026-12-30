package cn.shishan.recommend;

import org.springframework.web.context.annotation.RequestScope;
import org.springframework.stereotype.Component;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import jakarta.servlet.http.HttpServletRequest;

@Component
@RequestScope
public class Identity {
    private final HttpServletRequest request;
    private Profile cached;
    record Profile(String id,String nickname,String role){}
    Identity(HttpServletRequest request){this.request=request;}
    public Profile require(String... roles){
        if(cached==null) {
            String cookie=request.getHeader("Cookie");
            if(cookie==null)throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"请先登录");
            try{
                long started=System.nanoTime();
                cached=RestClient.create("http://127.0.0.1:18081").get().uri("/account/me")
                        .header("Cookie",cookie).header("X-Request-Id",java.util.Objects.toString(request.getHeader("X-Request-Id"),"local")).retrieve().body(Profile.class);
                var attributes=(org.springframework.web.context.request.ServletRequestAttributes)org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
                if(attributes!=null&&attributes.getResponse()!=null)attributes.getResponse().setHeader("X-Identity-Ms",Long.toString((System.nanoTime()-started)/1000000));
            }catch(HttpClientErrorException ex){
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"登录已失效，请重新登录");
            }catch(RestClientException ex){
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"账号服务暂不可用");
            }
        }
        if(roles.length>0 && !java.util.List.of(roles).contains(cached.role()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"无权执行此操作");
        return cached;
    }
}
