package cn.shishan.arena;

import java.util.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.transaction.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena/matches")
class ScoreBoard {
    static final String ACTIVE="NOT EXISTS (SELECT 1 FROM t_cancelled_event c WHERE c.event_id=e.id)";
    static final String QUERY="""
      SELECT m.id,m.event_id,m.round_no,m.slot_no,m.team_a,m.team_b,m.referee_id,m.version,m.status,m.start_at,m.finished_at,m.winner_id,
         p.venue,COALESCE(p.hours,1) hours,d.stage,d.round_label,COALESCE(d.best_of,o.best_of,3) best_of,COALESCE(o.format,'SINGLE') format,
         score.last_activity,
         f.team_id forfeit_id,f.reason forfeit_reason,
         rating.delta delta_a,
         a.team_name a,b.team_name b,u.nickname referee,e.name,e.game_code game,e.capacity,
         score.sa,score.sb
      FROM t_match m JOIN t_event e ON m.event_id=e.id
      LEFT JOIN t_event_options o ON o.event_id=e.id LEFT JOIN t_forfeit f ON f.match_id=m.id
      LEFT JOIN t_resource_plan p ON p.event_id=m.event_id LEFT JOIN t_match_detail d ON d.match_id=m.id
      LEFT JOIN t_team a ON m.team_a=a.id LEFT JOIN t_team b ON m.team_b=b.id LEFT JOIN t_user u ON m.referee_id=u.id
      LEFT JOIN t_rating_change rating ON rating.match_id=m.id AND rating.team_id=m.team_a
      JOIN LATERAL (
        SELECT MAX(g.recorded_at) last_activity,
               COUNT(CASE WHEN g.winner_id=m.team_a THEN 1 END) sa,
               COUNT(CASE WHEN g.winner_id=m.team_b THEN 1 END) sb
        FROM t_game g WHERE g.match_id=m.id
      ) score ON TRUE
      """;
    private final Store s;
    private final ApplicationEventPublisher bus;
    final Competition competition;
    ScoreBoard(Store s, ApplicationEventPublisher bus,Competition competition){this.s=s;this.bus=bus;this.competition=competition;}
    @GetMapping List<?> matches(@RequestParam(required=false) Long eventId){
        String where=" WHERE "+ACTIVE+" AND e.status IN ('PUBLISHED','FINISHED')";
        String order=" ORDER BY FIELD(m.status,'LIVE','READY','WAITING','FINISHED'),m.finished_at DESC,m.start_at,m.id DESC";
        if(eventId!=null)return s.listRows(QUERY+where+" AND m.event_id=?"+order,eventId);
        return s.listRows(QUERY+where+order);
    }
    @Transactional(readOnly=true) @GetMapping("/{id}")
    public Map<String,Object> snapshot(@PathVariable long id){
        var m=s.one(QUERY+" WHERE m.id=? AND "+ACTIVE+" AND e.status IN ('PUBLISHED','FINISHED')",id);
        m.put("games",s.rows("""
            SELECT g.game_no,g.winner_id,g.recorded_at,
              JSON_UNQUOTE(JSON_EXTRACT(d.games,CONCAT('$[',g.game_no-1,'].map'))) map_name,
              JSON_UNQUOTE(JSON_EXTRACT(d.games,CONCAT('$[',g.game_no-1,'].sa'))) rounds_a,
              JSON_UNQUOTE(JSON_EXTRACT(d.games,CONCAT('$[',g.game_no-1,'].sb'))) rounds_b,
              JSON_UNQUOTE(JSON_EXTRACT(d.games,CONCAT('$[',g.game_no-1,'].duration'))) duration
            FROM t_game g LEFT JOIN t_match_detail d ON d.match_id=g.match_id
            WHERE g.match_id=? ORDER BY g.game_no
            """,id));
        m.put("arrivals",s.rows("SELECT team_id,arrived_at FROM t_checkin WHERE match_id=?",id));
        m.put("rating",s.rows("SELECT team_id,rating_before,delta FROM t_rating_change WHERE match_id=?",id));
        return m;
    }
    static double chance(int a,int b){return 1/(1+Math.pow(10,(b-a)/400.0));}
    record Score(long winnerId,UUID requestId,int version){}
    @Transactional(isolation=Isolation.READ_COMMITTED)
    @PostMapping("/{id}/games")
    public ResponseEntity<?> submit(@PathVariable long id,@RequestBody Score command){
        String user=s.uid("REF");
        check(command.requestId!=null,"缺少请求编号");
        long event=Long.parseLong(s.one("SELECT event_id FROM t_match WHERE id=?",id).get("event_id").toString());
        var e=s.lock(event);
        var m=s.one("SELECT * FROM t_match WHERE id=? FOR UPDATE",id);
        owner(user.equals(m.get("referee_id")));
        var previous=s.rows("SELECT * FROM t_game WHERE request_id=?",command.requestId.toString());
        String winner=String.valueOf(command.winnerId);
        if(!previous.isEmpty()){
            var g=previous.getFirst();
            check(String.valueOf(id).equals(g.get("match_id")) && user.equals(g.get("referee_id"))
                && winner.equals(g.get("winner_id")) && command.version==num(g,"base_version"),"请求编号与原有录分冲突");
            return ResponseEntity.ok(snapshot(id));
        }
        if(!"PUBLISHED".equals(e.get("status")) || !Set.of("LIVE","READY").contains(m.get("status"))
              || num(m,"version")!=command.version)
            return ResponseEntity.status(409).body(Map.of("message","场次不可录分或版本过期，请刷新","version",num(m,"version")));
        if(!winner.equals(m.get("team_a")) && !winner.equals(m.get("team_b")))
             throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"胜方必须是本场战队");
        s.one("SELECT id FROM t_user WHERE id=? FOR UPDATE",user);
        check(s.count("SELECT COUNT(*) FROM t_match WHERE referee_id=? AND status='LIVE' AND id<>?",user,id)==0,"请先完成当前正在执裁的比赛");
        check(s.count("SELECT COUNT(*) FROM t_match WHERE id=? AND start_at<=NOW()",id)==1,"尚未到开赛时间");
        int gameNo=1+s.count("SELECT COUNT(*) FROM t_game WHERE match_id=?",id);
        s.db.update("INSERT INTO t_game(match_id,game_no,winner_id,referee_id,request_id,base_version) VALUES(?,?,?,?,?,?)",
            id,gameNo,winner,user,command.requestId.toString(),command.version);
        s.audit("逐局录分","场次 #"+id+" · 第 "+gameNo+" 局",null,"胜方 #"+winner,null);
        boolean done=s.count("SELECT COUNT(*) FROM t_game WHERE match_id=? AND winner_id=?",id,winner)==Competition.required(e);
        return finish(id,event,m,e,winner,done);
    }
    record DefaultLoss(long teamId,int version,String reason){}
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/{id}/forfeit")
    public ResponseEntity<?> forfeit(@PathVariable long id,@RequestBody DefaultLoss form){
        String actor=s.uid("ADMIN","REF");
        String reason=text(form.reason,200);
        long event=Long.parseLong((String)s.one("SELECT event_id FROM t_match WHERE id=?",id).get("event_id"));
        var e=s.lock(event);
        var m=s.one("SELECT * FROM t_match WHERE id=? FOR UPDATE",id);
        owner(actor.equals(m.get("referee_id"))||s.auth.require().role().equals("ADMIN"));
        check("PUBLISHED".equals(e.get("status"))&&num(m,"version")==form.version&&Set.of("READY","LIVE").contains(m.get("status")),"场次不可判负或已变更");
        check(s.count("SELECT COUNT(*) FROM t_match WHERE id=? AND start_at<=NOW()",id)==1,"未到开赛时间");
        String loser=Long.toString(form.teamId);
        check(loser.equals(m.get("team_a"))||loser.equals(m.get("team_b")),"无效队伍");
        String winner=(String)m.get(loser.equals(m.get("team_a"))?"team_b":"team_a");
        s.db.update("INSERT INTO t_forfeit VALUES(?,?,?)",id,loser,reason);
        int games=s.count("SELECT COUNT(*) FROM t_game WHERE match_id=?",id);
        int needed=Competition.required(e)-s.count("SELECT COUNT(*) FROM t_game WHERE match_id=? AND winner_id=?",id,winner);
        for(int i=1;i<=needed;i++)
            s.db.update("INSERT INTO t_game(match_id,game_no,winner_id,referee_id,request_id,base_version) VALUES(?,?,?,?,?,?)",
                 id,games+i,winner,m.get("referee_id"),UUID.randomUUID().toString(),form.version);
        s.audit("弃权判负","场次 #"+id,null,loser,reason);
        return finish(id,event,m,e,winner,true);
    }
    private ResponseEntity<?> finish(long id,long event,Map<String,Object> m,Map<String,Object> e,String winner,boolean done){
        s.db.update("UPDATE t_match SET status=?,winner_id=?,finished_at=IF(?,NOW(),NULL),version=version+1 WHERE id=?",
            done?"FINISHED":"LIVE",done?winner:null,done,id);
        if(done){
            settle(id,m,winner);
            int round=num(m,"round_no"), slot=num(m,"slot_no");
            if(Competition.multi(e)){
                for(long next:competition.advance(event,e,round))bus.publishEvent(new LiveScores.Changed(next,snapshot(next)));
            }else if((1<<round)==num(e,"capacity")){
                s.db.update("UPDATE t_event SET status='FINISHED',champion_id=? WHERE id=?",winner,event);
                s.visibility(event,false);
            }else{
                String side=slot%2==1?"team_a":"team_b";
                check(s.db.update("UPDATE t_match SET "+side+"=? WHERE event_id=? AND round_no=? AND slot_no=? AND "+side+" IS NULL",
                  winner,event,round+1,(slot+1)/2)==1,"晋级签位冲突");
                s.db.update("UPDATE t_match SET status='READY' WHERE event_id=? AND round_no=? AND slot_no=? AND team_a IS NOT NULL AND team_b IS NOT NULL",
                  event,round+1,(slot+1)/2);
                // The next round has its own subscribers even before either team qualifies.
                long next=s.db.queryForObject("""
                    SELECT id FROM t_match WHERE event_id=? AND round_no=? AND slot_no=?
                    """,Long.class,event,round+1,(slot+1)/2);
                bus.publishEvent(new LiveScores.Changed(next,snapshot(next)));
            }
        }
        var result=snapshot(id);
        bus.publishEvent(new LiveScores.Changed(id,result));
        return ResponseEntity.status(201).body(result);
    }
    int points(Object team){return s.count("SELECT 1500+COALESCE(SUM(delta),0) FROM t_rating_change WHERE team_id=?",team);}
    void settle(long match,Map<String,Object> m,String winner){
        Object a=m.get("team_a"),b=m.get("team_b");
        s.rows("SELECT id FROM t_team WHERE id IN (?,?) ORDER BY id FOR UPDATE",a,b);
        int x=points(a),y=points(b);
        long d=Math.round(32*((winner.equals(a)?1:0)-chance(x,y)));
        s.db.update("INSERT INTO t_rating_change(match_id,team_id,rating_before,delta) VALUES(?,?,?,?),(?,?,?,?)",match,a,x,d,match,b,y,-d);
    }
}
