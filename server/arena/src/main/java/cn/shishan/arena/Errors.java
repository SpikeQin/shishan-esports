package cn.shishan.arena;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.dao.DataIntegrityViolationException;
import java.util.Map;

@RestControllerAdvice
class Errors {
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> status(ResponseStatusException error){
        String reason=error.getReason();
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("message",reason==null?"请核对登录信息和权限":reason));
    }
    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
        org.springframework.web.bind.MissingServletRequestParameterException.class})
    ResponseEntity<?> invalid(){
        return ResponseEntity.badRequest().body(Map.of("message","请求参数不完整或格式有误，请检查后重试"));
    }
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<?> conflict(){
        return ResponseEntity.status(409).body(Map.of("message","记录重复或时间冲突，请检查后重试"));
    }
}
