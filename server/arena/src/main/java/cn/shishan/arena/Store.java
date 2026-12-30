package cn.shishan.arena;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Component
class Store {
    final JdbcTemplate db;
    final Identity auth;
    Store(JdbcTemplate db,Identity auth){this.db=db;this.auth=auth;}
    String uid(String... roles){return auth.require(roles).id();}
    static void check(boolean ok,String reason){
        if(!ok)throw new ResponseStatusException(HttpStatus.CONFLICT,reason);
    }
    static void owner(boolean ok){
        if(!ok)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅指定负责人可操作");
    }
    static String text(String input,int max){
        check(input!=null && !input.isBlank() && input.length()<=max,"请输入 1 至 "+max+" 字的内容");
        return input.strip();
    }
    static String game(String game){
        check(List.of("LOL","VAL","HOK","CS2").contains(game),"不支持此游戏");
        return game;
    }
    // Public lists have explicit, unique column aliases. Resolve metadata once per query.
    List<Map<String,Object>> listRows(String sql,Object... args){
        return db.query(sql,rs->{
            var meta=rs.getMetaData();
            int count=meta.getColumnCount();
            String[] names=new String[count];
            boolean[] ids=new boolean[count];
            for(int i=0;i<count;i++){
                names[i]=meta.getColumnLabel(i+1);
                ids[i]=isId(names[i]);
            }
            var result=new ArrayList<Map<String,Object>>();
            while(rs.next()){
                Map<String,Object> row=LinkedHashMap.newLinkedHashMap(count);
                for(int i=0;i<count;i++){
                    Object value=ids[i]?rs.getString(i+1):rs.getObject(i+1);
                    row.put(names[i],formatValue(value));
                }
                result.add(row);
            }
            return result;
        },args);
    }
    private static boolean isId(String key){
        return key.equals("id")||key.endsWith("_id")||key.equals("team_a")||key.equals("team_b");
    }
    private static Object formatValue(Object value){
        if(value instanceof java.sql.Timestamp t)value=t.toLocalDateTime();
        if(value instanceof java.time.LocalDateTime t)return t.atOffset(java.time.ZoneOffset.ofHours(8)).toString();
        return value;
    }
    List<Map<String,Object>> rows(String sql,Object... args){
        var rows=db.queryForList(sql,args);
        for(var row:rows)row.replaceAll((k,v)->v!=null&&isId(k)?v.toString():formatValue(v));
        return rows;
    }
    Map<String,Object> one(String sql,Object... args){
        var found=rows(sql,args);
        if(found.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"找不到相关记录");
        return found.getFirst();
    }
    int count(String sql,Object... args){return db.queryForObject(sql,Integer.class,args);}
    static int num(Map<String,Object> row,String key){return ((Number)row.get(key)).intValue();}
    long inserted(){return db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);}
    void visibility(long event,boolean visible){
        db.update("INSERT INTO t_visibility(event_id,visible) VALUES(?,?)",event,visible);
    }
    void audit(String action,String target,Object before,Object after,String reason){
        db.update("INSERT INTO t_operation_log(actor_id,action,target,before_value,after_value,reason) VALUES(?,?,?,?,?,?)",
            uid(),action,target,Objects.toString(before,null),Objects.toString(after,null),reason);
    }
    Map<String,Object> lock(long id){
        var row=one("SELECT e.*,"+Competition.OPTIONS+" FROM t_event e LEFT JOIN t_event_options o ON o.event_id=e.id WHERE e.id=? FOR UPDATE",id);
        check(rows("SELECT event_id FROM t_cancelled_event WHERE event_id=? FOR UPDATE",id).isEmpty(),"赛事已取消");
        return row;
    }
}
