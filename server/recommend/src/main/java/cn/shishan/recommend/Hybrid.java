package cn.shishan.recommend;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static cn.shishan.recommend.Interests.*;

@RestController
@RequestMapping("/recommend")
class Hybrid {
    final JdbcTemplate db;
    final Identity auth;
    final Interests interests;
    final HotController hot;
    final ObjectMapper json;
    Hybrid(JdbcTemplate db,Identity auth,Interests interests,HotController hot,ObjectMapper json){
        this.db=db;this.auth=auth;this.interests=interests;this.hot=hot;this.json=json;
    }
    record Pref(Set<String> games,Set<String> teams,Set<String> players){}
    static Pref empty(){return new Pref(Set.of(),Set.of(),Set.of());}
    Pref load(String user) throws Exception{
        var records=db.queryForList("SELECT preferences FROM t_preference WHERE user_id=?",String.class,user);
        return records.isEmpty()?empty():json.readValue(records.getFirst(),Pref.class);
    }
    @PutMapping("/preferences")
    void save(@RequestBody Pref p) throws Exception{
        String uid=auth.require().id();
        if(p.games==null||p.teams==null||p.players==null||!Set.of("LOL","VAL","HOK","CS2").containsAll(p.games)
            ||p.teams.size()+p.players.size()>500||java.util.stream.Stream.concat(p.teams.stream(),p.players.stream())
            .anyMatch(v->v==null||!v.matches("[0-9]{1,18}")))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请检查偏好选项");
        db.update("INSERT INTO t_preference(user_id,preferences) VALUES(?,?) ON DUPLICATE KEY UPDATE preferences=VALUES(preferences)",uid,json.writeValueAsString(p));
    }
    record Reaction(String kind){}
    @PutMapping("/feedback/{id}")
    void feedback(@PathVariable long id,@RequestBody Reaction input){
        String uid=auth.require().id();
        if("RESET".equals(input.kind)){db.update("DELETE FROM t_feedback WHERE user_id=? AND event_id=?",uid,id);return;}
        if(!"LESS".equals(input.kind)&&!"HIDE".equals(input.kind))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"反馈类型无效");
        interests.validate(id);
        db.update("INSERT INTO t_feedback(user_id,event_id,kind) VALUES(?,?,?) ON DUPLICATE KEY UPDATE kind=VALUES(kind)",uid,id,input.kind);
    }
    static Map<String,String> games(JdbcTemplate db){
        Map<String,String> result=new HashMap<>();
        db.query("SELECT id,game_code FROM t_event",(org.springframework.jdbc.core.RowCallbackHandler)r->result.put(r.getString(1),r.getString(2)));
        return result;
    }
    record Weights(int cf,int affinity,int game,int following,int heat,int diversity){}
    static Weights config(JdbcTemplate db){
        return db.queryForObject("SELECT cf,affinity,game,following,heat,diversity FROM t_rank_config WHERE id=1",
            (r,n)->new Weights(r.getInt(1),r.getInt(2),r.getInt(3),r.getInt(4),r.getInt(5),r.getInt(6)));
    }
    @GetMapping("/weights")
    Weights weights(){auth.require("ADMIN");return config(db);}
    @PutMapping("/weights")
    void configure(@RequestBody Weights w){
        auth.require("ADMIN");
        if(java.util.stream.IntStream.of(w.cf,w.affinity,w.game,w.following,w.heat,w.diversity).anyMatch(x->x<0||x>100)
            ||w.cf+w.affinity+w.game+w.following+w.heat==0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"权重范围 0 至 100，正向权重不可全为零");
        db.update("UPDATE t_rank_config SET cf=?,affinity=?,game=?,following=?,heat=?,diversity=? WHERE id=1",
            w.cf,w.affinity,w.game,w.following,w.heat,w.diversity);
    }
    record Item(String id,String reason,String method,double score,Map<String,Double> parts,List<Evidence> evidence){}
    static List<Item> rank(Map<String,Double> seen,Matrix model,Map<String,String> names,List<String> popular,
                Map<String,String> games, Pref p,Set<String> following,Map<String,String> feedback){
        return rank(seen,model,names,popular,games,p,following,feedback,new Weights(45,20,25,35,10,12));
    }
    static List<Item> rank(Map<String,Double> seen,Matrix model,Map<String,String> names,List<String> popular,
                Map<String,String> games, Pref p,Set<String> following,Map<String,String> feedback,Weights wgt){
        var affinity=new HashMap<String,Double>();
        seen.forEach((id,w)->affinity.merge(games.get(id),w,Double::sum));
        double peak=affinity.values().stream().mapToDouble(Double::doubleValue).max().orElse(1);
        var list=new ArrayList<Item>();
        for(String id:popular){
            if(seen.containsKey(id)||feedback.containsKey(id)||!names.containsKey(id))continue;
            var evidence=new ArrayList<Evidence>();
            seen.forEach((a,w)->{
                var sim=model.getOrDefault(a,Map.of()).getOrDefault(id,0d);
                if(sim>0)evidence.add(new Evidence(a,w,sim,w*sim));
            });
            String game=games.get(id);
            var parts=new LinkedHashMap<String,Double>();
            double cf=evidence.stream().mapToDouble(Evidence::contribution).sum();
            parts.put("协同过滤",wgt.cf*cf/(cf+2));
            parts.put("同类赛事",wgt.affinity*affinity.getOrDefault(game,0d)/peak);
            parts.put("项目偏好",p.games.contains(game)?wgt.game:0d);
            parts.put("战队与选手",following.contains(id)?wgt.following:0d);
            parts.put("热门排名",(double)wgt.heat*(popular.size()-popular.indexOf(id))/popular.size());
            if(feedback.entrySet().stream().anyMatch(f->f.getValue().equals("LESS")&&game.equals(games.get(f.getKey()))))parts.put("减少同类",-35d);
            var reason=following.contains(id)?"关注的战队或选手参赛":p.games.contains(game)?"你偏好的游戏":cf>0?"相似用户也在关注":affinity.containsKey(game)?"近期常看此项目":"近期热门";
            double score=parts.values().stream().mapToDouble(Double::doubleValue).sum();
            list.add(new Item(id,reason,"HYBRID",score,parts,evidence));
        }
        var chosen=new ArrayList<Item>();var used=new HashSet<String>();
        while(!list.isEmpty()&&chosen.size()<3){
            Item best=null;
            for(Item item:list){
                var current=item;
                if(used.contains(games.get(item.id))){
                    var parts=new LinkedHashMap<>(item.parts);
                    parts.put("同类去重",-(double)wgt.diversity);
                    current=new Item(item.id,item.reason,item.method,item.score-wgt.diversity,parts,item.evidence);
                }
                if(best==null||current.score>best.score)best=current;
            }
            chosen.add(best);used.add(games.get(best.id));
            String key=best.id;list.removeIf(x->x.id.equals(key));
        }
        return chosen;
    }
    @GetMapping("/feed")
    Map<String,Object> feed() throws Exception{
        String user=auth.require().id();
        Pref pref=load(user);
        var reactions=new HashMap<String,String>();
        db.query("SELECT event_id,kind FROM t_feedback WHERE user_id=?",(org.springframework.jdbc.core.RowCallbackHandler)r->reactions.put(r.getString(1),r.getString(2)),user);
        var names=interests.candidates();
        var heat=hot.heat();
        var popular=names.keySet().stream().sorted(Comparator.<String>comparingLong(id->heat.getOrDefault(id,0L)).reversed()).toList();
        var graph=new Matrix();Map<String,Double> seen=new HashMap<>();
        interests.profile(user,graph,seen);
        var following=new HashSet<String>();
        if(!pref.teams.isEmpty()||!pref.players.isEmpty())db.query("""
            SELECT x.event_id,x.team_id,p.user_id FROM t_entry x JOIN t_entry_player p ON x.id=p.entry_id
            WHERE x.status='APPROVED'""",(org.springframework.jdbc.core.RowCallbackHandler)r->{
            if(pref.teams.contains(r.getString(2))||pref.players.contains(r.getString(3)))following.add(r.getString(1));
        });
        return Map.of("prefs",pref,"feedback",reactions,"items",rank(seen,graph,names,popular,games(db),pref,following,reactions,config(db)),
            "configured",db.queryForObject("SELECT COUNT(*) FROM t_preference WHERE user_id=?",Integer.class,user)>0);
    }
}
