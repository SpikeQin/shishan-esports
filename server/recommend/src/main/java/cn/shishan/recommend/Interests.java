package cn.shishan.recommend;

import org.springframework.web.bind.annotation.*;


import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.scheduling.annotation.*;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.web.client.RestClient;
import java.util.*;


@RestController
@EnableScheduling
@RequestMapping("/recommend")
public class Interests {
    private final JdbcTemplate db;
    private final Identity auth;
    private final HotController hot;
    private final RestClient catalog=RestClient.create("http://127.0.0.1:18082");
    public Interests(JdbcTemplate db,Identity auth,HotController hot){this.db=db;this.auth=auth;this.hot=hot;}
    void validate(long event){
        catalog.get().uri("/arena/events/{id}",event).retrieve().toBodilessEntity();
    }
    @PostMapping("/views/{id}")
    void view(@PathVariable long id){
        String user=auth.require().id();
        validate(id);
        db.update("INSERT INTO t_view_daily VALUES(?,?,CURDATE()) ON DUPLICATE KEY UPDATE view_date=CURDATE()",user,id);
        hot.invalidate();
    }
    @GetMapping("/favorites")
    List<String> favorites(){
        return db.queryForList("SELECT event_id FROM t_favorite WHERE user_id=? AND enabled=1 ORDER BY changed_at DESC",String.class,auth.require().id());
    }
    record Mark(boolean enabled){}
    @Transactional @PutMapping("/favorites/{id}")
    void mark(@PathVariable long id,@RequestBody Mark mark){
        String user=auth.require().id();
        validate(id);
        db.update("""
            INSERT INTO t_favorite(user_id,event_id,enabled) VALUES(?,?,?)
            ON DUPLICATE KEY UPDATE changed_at=IF(enabled=?,changed_at,NOW()),enabled=?""",user,id,mark.enabled,mark.enabled,mark.enabled);
        db.update("""
            INSERT INTO t_mark_journal(user_id,event_id,enabled)
            SELECT ?,?,? WHERE COALESCE((SELECT enabled FROM t_mark_journal WHERE user_id=? AND event_id=? ORDER BY changed_at DESC,id DESC LIMIT 1),-1)<>?
            """,user,id,mark.enabled,user,id,mark.enabled);
        hot.invalidate();
    }
    @GetMapping("/visits")
    List<?> visits(){
        auth.require("ADMIN");
        return db.queryForList("""
           WITH RECURSIVE days(d) AS (SELECT CURDATE()-INTERVAL 6 DAY UNION ALL SELECT d+INTERVAL 1 DAY FROM days WHERE d<CURDATE())
           SELECT DATE_FORMAT(d,'%m.%d') dayLabel,COUNT(DISTINCT user_id) total FROM days LEFT JOIN t_view_daily ON view_date=d GROUP BY d ORDER BY d""");
    }

    // Count people across the whole period, not the sum of seven daily counts.
    @GetMapping("/audience")
    Map<String,Object> audience(){
        auth.require("ADMIN");
        var events=db.queryForList("""
            SELECT CAST(event_id AS CHAR) id,COUNT(DISTINCT user_id) visitors
            FROM t_view_daily WHERE view_date BETWEEN CURDATE()-INTERVAL 6 DAY AND CURDATE()
            GROUP BY event_id""");
        var days=db.queryForList("""
            SELECT e.game_code game,DATE_FORMAT(v.view_date,'%Y-%m-%d') dayKey,COUNT(DISTINCT v.user_id) total
            FROM t_view_daily v JOIN t_event e ON e.id=v.event_id
            WHERE v.view_date BETWEEN CURDATE()-INTERVAL 6 DAY AND CURDATE()
            GROUP BY e.game_code,v.view_date""");
        return Map.of("events",events,"days",days);
    }

    static final String WEIGHTS="""
      SELECT user_id,event_id,SUM(w) weight FROM (
        SELECT user_id,event_id,LEAST(3,SUM(POW(0.5,DATEDIFF(CURDATE(),view_date)/14))) w FROM t_view_daily
          WHERE view_date BETWEEN CURDATE()-INTERVAL 29 DAY AND CURDATE() GROUP BY user_id,event_id
        UNION ALL SELECT user_id,event_id,3 FROM t_favorite WHERE enabled=1
      ) v GROUP BY user_id,event_id
      """;
    static final class Matrix extends HashMap<String,Map<String,Double>> {}
    Matrix weights(){
        Matrix result=new Matrix();
        db.query(WEIGHTS,(org.springframework.jdbc.core.RowCallbackHandler)
          r->result.computeIfAbsent(r.getString(1),k->new HashMap<>()).put(r.getString(2),r.getDouble(3)));
        return result;
    }
    static Matrix similarities(Matrix profiles){
        var squares=new HashMap<String,Double>();
        Matrix pairs=new Matrix(),result=new Matrix();
        profiles.values().forEach(profile->profile.forEach((a,x)->{
            squares.merge(a,x*x,Double::sum);
            profile.forEach((b,y)->{if(!a.equals(b))pairs.computeIfAbsent(a,k->new HashMap<>()).merge(b,x*y,Double::sum);});
        }));
        pairs.forEach((a,others)->{
            others.replaceAll((b,v)->Math.min(1,v/Math.sqrt(squares.get(a)*squares.get(b))));
            var best=new LinkedHashMap<String,Double>();
            others.entrySet().stream().sorted(Map.Entry.<String,Double>comparingByValue().reversed()
               .thenComparingLong(e->Long.parseLong(e.getKey()))).limit(10).forEach(e->best.put(e.getKey(),e.getValue()));
            result.put(a,best);
        });
        return result;
    }
    @Scheduled(cron="0 0 2 * * *",zone="Asia/Shanghai")
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void train(){
        var model=similarities(weights());
        db.update("DELETE FROM t_similarity");
        if(model.isEmpty())return;
        var batch=new ArrayList<Object[]>();
        model.forEach((a,neighbors)->neighbors.forEach((b,value)->batch.add(new Object[]{a,b,value})));
        db.batchUpdate("INSERT INTO t_similarity VALUES(?,?,?,NOW())",batch);
    }
    @PostMapping("/train") @Transactional
    public Map<String,Integer> retrain(){
        auth.require("ADMIN");
        train();
        return Map.of("pairs",db.queryForObject("SELECT COUNT(*) FROM t_similarity",Integer.class));
    }

    record Evidence(String id,double weight,double similarity,double contribution){}
    record Pick(String id,String reason,String method,double score,List<Evidence> evidence){}
    static List<Pick> pick(Map<String,Double> seen,Matrix model,Map<String,String> names,List<String> popular){
        Map<String,Double> score=new HashMap<>();
        Map<String,List<Evidence>> evidence=new HashMap<>();
        seen.forEach((a,w)->model.getOrDefault(a,Map.of()).forEach((b,sim)->{
            if(seen.containsKey(b)||!names.containsKey(b)||sim<=0)return;
            double contribution=w*sim;
            score.merge(b,contribution,Double::sum);
            evidence.computeIfAbsent(b,k->new ArrayList<>()).add(new Evidence(a,w,sim,contribution));
        }));
        List<Pick> items=new ArrayList<>();
        score.keySet().stream().sorted(Comparator.<String>comparingDouble(score::get).reversed()
            .thenComparingInt(b->popular.contains(b)?popular.indexOf(b):Integer.MAX_VALUE)
            .thenComparingLong(Long::parseLong)).limit(3).forEach(b->{
                var sources=evidence.get(b);
                sources.sort(Comparator.comparingDouble(Evidence::contribution).reversed().thenComparing(Evidence::id));
                items.add(new Pick(b,"因为你关注了"+names.getOrDefault(sources.getFirst().id,"相关赛事"),
                        "ITEM_CF",score.get(b),sources));
            });
        for(String id:popular){
            if(items.size()==3)break;
            if(names.containsKey(id) && !seen.containsKey(id) && !score.containsKey(id))
                items.add(new Pick(id,seen.isEmpty()?"近期热门":"热门补位","POPULAR",0,List.of()));
        }
        return items;
    }
    record Event(String id,String name,String state){}
    Map<String,String> candidates(){
        var names=new LinkedHashMap<String,String>();
        for(var e:Objects.requireNonNull(catalog.get().uri("/arena/events").retrieve().body(Event[].class)))
            if(!"已结束".equals(e.state))names.put(e.id,e.name);
        return names;
    }
    @GetMapping("/for-me")
    List<Pick> personal(){
        String id=auth.require().id();
        var names=candidates();
        var heat=hot.heat();
        // The catalog already breaks heat ties by start time, then event id.
        var popular=names.keySet().stream().sorted(Comparator.<String>comparingLong(
                key->heat.getOrDefault(key,0L)).reversed()).toList();
        Matrix model=new Matrix();
        Map<String,Double> seen=new HashMap<>();
        profile(id,model,seen);
        return pick(seen,model,names,popular);
    }
    void profile(String id,Matrix model,Map<String,Double> seen){
        db.query("""
            SELECT w.event_id,w.weight,s.neighbor_id,s.similarity
            FROM (
                SELECT event_id,SUM(v) weight FROM (
                    SELECT event_id,LEAST(3,SUM(POW(0.5,DATEDIFF(CURDATE(),view_date)/14))) v FROM t_view_daily
                    WHERE user_id=? AND view_date BETWEEN CURDATE()-INTERVAL 29 DAY AND CURDATE() GROUP BY event_id
                    UNION ALL SELECT event_id,3 FROM t_favorite WHERE user_id=? AND enabled=1
                ) x GROUP BY event_id
            ) w LEFT JOIN t_similarity s ON w.event_id=s.event_id
            """,(org.springframework.jdbc.core.RowCallbackHandler)r->{
                String source=r.getString(1),neighbor=r.getString(3);
                seen.put(source,r.getDouble(2));
                if(neighbor!=null)model.computeIfAbsent(source,k->new HashMap<>()).put(neighbor,r.getDouble(4));
            },id,id);
    }

    @GetMapping("/interests")
    List<?> interests(){
        String user=auth.require().id();
        return db.queryForList("""
            SELECT e.game_code game,SUM(w) weight FROM (
                SELECT event_id,LEAST(3,SUM(POW(0.5,DATEDIFF(CURDATE(),view_date)/14))) w FROM t_view_daily WHERE user_id=?
                   AND view_date BETWEEN CURDATE()-INTERVAL 29 DAY AND CURDATE() GROUP BY event_id
                UNION ALL SELECT event_id,3 FROM t_favorite WHERE user_id=? AND enabled=1
            ) p JOIN t_event e ON p.event_id=e.id GROUP BY e.game_code""",user,user);
    }
    @GetMapping("/telemetry")
    Map<String,Object> telemetry(){auth.require("ADMIN");return hot.stats();}
    @GetMapping("/model")
    Map<String,Object> overview(){
        auth.require("ADMIN");
        var inputs=weights();
        var names=candidates();
        var edges=db.queryForList("""
            SELECT CAST(event_id AS CHAR) sourceId,CAST(neighbor_id AS CHAR) neighborId,similarity
            FROM t_similarity""");
        Set<String> reached=new HashSet<>();
        Matrix graph=new Matrix();
        for(var edge:edges)graph.computeIfAbsent(edge.get("sourceId").toString(),k->new HashMap<>())
            .put(edge.get("neighborId").toString(),((Number)edge.get("similarity")).doubleValue());
        for(var seen:inputs.values())pick(seen,graph,names,List.of()).forEach(item->reached.add(item.id));
        String time=db.queryForObject("SELECT COALESCE(DATE_FORMAT(MAX(trained_at),'%Y-%m-%d %H:%i'),'暂无模型') FROM t_similarity",String.class);
        return Map.of("profiles",inputs.size(),"edges",edges,"available",names.size(),"reached",reached.size(),
                "trained",time,"cold",hot.hot().stream().limit(3).toList());
    }

    record Window(String id,String name,boolean visible,java.time.LocalDateTime time,boolean estimated){}
    static Map<String,String> at(List<Window> windows,java.time.LocalDateTime cutoff){
        var names=new LinkedHashMap<String,String>();
        for(var w:windows){
            if(!w.time.isBefore(cutoff))break;
            if(w.visible)names.put(w.id,w.name);else names.remove(w.id);
        }
        return names;
    }
    static class Measure {
        int samples,hits;
        double gain;
        Set<String> reach=new HashSet<>();
        void add(List<Hybrid.Item> rows,String target){
            samples++;
            for(int i=0;i<rows.size();i++){
                reach.add(rows.get(i).id());
                if(target.equals(rows.get(i).id())){hits++;gain+=Math.log(2)/Math.log(i+2);}
            }
        }
        Map<String,Object> report(int candidates){
            return Map.of("samples",samples,"hits",hits,"precision",hits/(3d*Math.max(1,samples)),
              "recall",hits/(double)Math.max(1,samples),"ndcg",gain/Math.max(1,samples),
              "coverage",reach.size()/(double)Math.max(1,candidates));
        }
    }
    @GetMapping("/evaluation")
    public Map<String,Object> evaluation(){
        auth.require("ADMIN");
        var config=Hybrid.config(db);
        var windows=db.query("""
            SELECT v.event_id,e.name,v.visible,v.changed_at,v.estimated FROM t_visibility v JOIN t_event e ON v.event_id=e.id
            ORDER BY v.changed_at,v.id""",(r,n)->new Window(r.getString(1),r.getString(2),r.getBoolean(3),r.getObject(4,java.time.LocalDateTime.class),r.getBoolean(5)));
        var latest=db.queryForList("""
            SELECT uid,eid,ts FROM (
             SELECT CAST(user_id AS CHAR) uid,CAST(event_id AS CHAR) eid,changed_at ts,
             ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY changed_at DESC,id DESC) rn FROM (
              SELECT *,ROW_NUMBER() OVER(PARTITION BY user_id,event_id ORDER BY changed_at DESC,id DESC) current_mark
              FROM t_mark_journal) a WHERE current_mark=1 AND enabled=1
            ) b WHERE rn=1""");
        var experiments=new LinkedHashMap<String,Hybrid.Weights>();
        experiments.put("当前配置",config);
        experiments.put("侧重协同",new Hybrid.Weights(75,10,0,0,5,8));
        experiments.put("侧重同类",new Hybrid.Weights(20,55,0,0,10,12));
        experiments.put("侧重热度",new Hybrid.Weights(15,10,0,0,45,4));
        var results=new LinkedHashMap<String,Measure>();
        experiments.keySet().forEach(k->results.put(k,new Measure()));
        var cold=new Measure();var active=new Measure();
        var games=Hybrid.games(db);
        var pool=new HashSet<String>();
        int cf=0,pop=0,pure=0,filled=0,skipped=0,min=Integer.MAX_VALUE,max=0;
        List<String> misses=new ArrayList<>();
        for(var item:latest){
            String uid=item.get("uid").toString(),target=item.get("eid").toString();
            var cutoff=java.time.LocalDateTime.parse(item.get("ts").toString().replace(' ','T'));
            var names=at(windows,cutoff);
            if(!names.containsKey(target)){skipped++;continue;}
            Matrix inputs=new Matrix();
            Map<String,Integer> heat=new HashMap<>();
            db.query("""
                WITH earlier AS (
                  SELECT user_id,event_id,enabled,ROW_NUMBER() OVER(PARTITION BY user_id,event_id ORDER BY changed_at DESC,id DESC) rn
                  FROM t_mark_journal WHERE changed_at<?
                )
                SELECT user_id,event_id,SUM(weight),SUM(heat) FROM (
                  SELECT user_id,event_id,LEAST(3,SUM(POW(0.5,DATEDIFF(DATE(?),view_date)/14))) weight,MAX(IF(view_date>=DATE(?)-INTERVAL 6 DAY,1,0)) heat
                  FROM t_view_daily WHERE view_date>=DATE(?)-INTERVAL 29 DAY AND view_date<DATE(?) GROUP BY user_id,event_id
                  UNION ALL SELECT user_id,event_id,3,3 FROM earlier WHERE enabled=1 AND rn=1
                ) x WHERE NOT(user_id=? AND event_id=?) GROUP BY user_id,event_id
                """,(org.springframework.jdbc.core.RowCallbackHandler)r->{
                    inputs.computeIfAbsent(r.getString(1),k->new HashMap<>()).put(r.getString(2),r.getDouble(3));
                    heat.merge(r.getString(2),r.getInt(4),Integer::sum);
                },cutoff,cutoff,cutoff,cutoff,cutoff,uid,target);
            var seen=inputs.getOrDefault(uid,Map.of());
            var popular=names.keySet().stream().filter(id->!seen.containsKey(id))
                .sorted(Comparator.<String>comparingInt(id->heat.getOrDefault(id,0)).reversed().thenComparingLong(Long::parseLong)).toList();
            pool.addAll(popular);min=Math.min(min,popular.size());max=Math.max(max,popular.size());
            var graph=similarities(inputs);
            var picks=pick(seen,graph,names,popular);
            for(var experiment:experiments.entrySet()){
                var items=Hybrid.rank(seen,graph,names,popular,games,Hybrid.empty(),Set.of(),Map.of(),experiment.getValue());
                results.get(experiment.getKey()).add(items,target);
                if(experiment.getKey().equals("当前配置"))(seen.size()<3?cold:active).add(items,target);
            }
            boolean found=picks.stream().anyMatch(p->p.id.equals(target));
            if(picks.stream().anyMatch(p->p.id.equals(target)&&p.method.equals("ITEM_CF")))pure++;
            if(picks.stream().anyMatch(p->p.method.equals("POPULAR")))filled++;
            if(found)cf++;
            else if(misses.size()<3)misses.add(names.get(target));
            if(popular.stream().limit(3).anyMatch(target::equals))pop++;
        }
        var current=results.get("当前配置");
        var output=new LinkedHashMap<String,Object>();
        output.putAll(Map.of("samples",current.samples,"hybrid",current.hits,"cf",cf,"pure",pure,"filled",filled,"hot",pop,"misses",misses,
            "metrics",current.report(pool.size())));
        output.put("cohorts",Map.of("新用户",cold.report(pool.size()),"活跃用户",active.report(pool.size())));
        output.put("experiments",experiments.entrySet().stream().map(x->Map.of("name",x.getKey(),"weights",x.getValue(),"score",results.get(x.getKey()).report(pool.size()))).toList());
        output.put("history",Map.of("estimated",windows.stream().filter(Window::estimated).map(Window::id).distinct().count(),
            "skipped",skipped,"min",current.samples==0?0:min,"max",max,"pool",pool.size()));
        return output;
    }
}
