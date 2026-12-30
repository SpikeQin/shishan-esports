package cn.shishan.arena;

import java.util.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena")
class Operations {
    private final Store s;
    private final ScoreBoard scores;
    private final ApplicationEventPublisher bus;
    private final Competition competition;
    Operations(Store s,ScoreBoard scores,ApplicationEventPublisher bus,Competition competition){
        this.competition=competition;
        this.s=s;this.scores=scores;this.bus=bus;
    }
    record Reason(String reason){}
    record ChangeRef(long referee,int version,String reason){}
    record Correction(List<String> winners,int version,String reason){}

    @GetMapping("/operations")
    List<?> log(){
        s.uid("ADMIN");
        return s.rows("""
            SELECT l.id,l.actor_id,u.nickname actor,u.role,l.action,l.target,l.before_value,l.after_value,l.reason,l.logged_at
            FROM t_operation_log l JOIN t_user u ON u.id=l.actor_id ORDER BY l.id DESC LIMIT 300""");
    }
    @GetMapping("/operations/page")
    Map<String,Object> page(@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="20") int size,
        @RequestParam(required=false) java.time.LocalDate date,@RequestParam(defaultValue="") String role,
        @RequestParam(defaultValue="") String q){
        s.uid("ADMIN");
        check(page>0&&size>0&&size<=100&&q.length()<=160&&role.length()<=12,"请检查查询条件");
        var args=new ArrayList<Object>();
        String sql=" FROM t_operation_log l JOIN t_user u ON l.actor_id=u.id WHERE 1=1";
        if(!role.isBlank()){sql+=" AND u.role=?";args.add(role);}
        if(date!=null){sql+=" AND l.logged_at>=? AND l.logged_at<?";args.add(date);args.add(date.plusDays(1));}
        if(!q.isBlank()){sql+=" AND INSTR(CONCAT_WS(' ',l.action,l.target,u.nickname,l.reason),?)>0";args.add(q.strip());}
        int total=s.count("SELECT COUNT(*)"+sql,args.toArray());
        args.add(size);args.add((page-1L)*size);
        var rows=s.rows("SELECT l.id,l.actor_id,u.nickname actor,u.role,l.action,l.target,l.before_value,l.after_value,l.reason,l.logged_at"+
            sql+" ORDER BY l.id DESC LIMIT ? OFFSET ?",args.toArray());
        return Map.of("total",total,"rows",rows);
    }
    @Transactional @DeleteMapping("/events/{id}")
    void deleteDraft(@PathVariable long id){
        s.uid("ADMIN");
        var event=s.lock(id);
        check("DRAFT".equals(event.get("status")),"仅可删除未开放的草稿");
        s.db.update("DELETE FROM t_art WHERE kind='event' AND owner_id=?",id);
        s.db.update("DELETE FROM t_event WHERE id=?",id);
        s.audit("删除草稿",event.get("name")+" #"+id,"草稿",null,null);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/events/{id}/cancel")
    void cancel(@PathVariable long id,@RequestBody Reason form){
        s.uid("ADMIN");
        String reason=text(form.reason,200);
        var e=s.lock(id);
        check(Set.of("OPEN","DRAWN","PUBLISHED").contains(e.get("status")),"仅可取消尚未比赛的赛事");
        check(s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND status IN ('FINISHED','LIVE')",id)==0,
                "已有录分，不能直接取消赛事");
        s.visibility(id,false);
        s.db.update("INSERT INTO t_cancelled_event(event_id,reason) VALUES(?,?)",id,reason);
        var ids=s.db.queryForList("SELECT id FROM t_match WHERE event_id=?",Long.class,id);
        s.db.update("UPDATE t_match SET referee_id=NULL,start_at=NULL WHERE event_id=?",id);
        for(long match:ids)bus.publishEvent(new LiveScores.Changed(match,
            Map.of("id",String.valueOf(match),"event_id",String.valueOf(id),"status","CANCELLED","reason",reason)));
        s.audit("取消赛事",e.get("name")+" #"+id,e.get("status"),"已取消",reason);
    }
    record Delay(java.time.LocalDateTime start,String reason){}
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/events/{id}/postpone")
    void postpone(@PathVariable long id,@RequestBody Delay form){
        s.uid("ADMIN");
        String reason=text(form.reason,200);
        var event=s.lock(id);
        check("PUBLISHED".equals(event.get("status")),"仅对已发布且未录分的赛程延期");
        var old=java.time.OffsetDateTime.parse((String)event.get("start_at")).toLocalDateTime();
        var start=form.start;
        check(start!=null&&start.isAfter(old)&&start.isAfter(java.time.LocalDateTime.now(java.time.ZoneId.of("Asia/Shanghai")))
            &&start.getMinute()==0&&start.getSecond()==0&&start.getNano()==0,"请选择更晚的未来整点");
        var fixtures=s.rows("SELECT id,status,referee_id,start_at FROM t_match WHERE event_id=? ORDER BY start_at DESC FOR UPDATE",id);
        check(!fixtures.isEmpty()&&fixtures.stream().allMatch(m->Set.of("READY","WAITING").contains(m.get("status"))),"已有录分，不可整体延期");
        long hours=java.time.Duration.between(old,start).toHours();
        check(s.count("""
            SELECT COUNT(*) FROM t_match a JOIN t_match b ON a.referee_id=b.referee_id
             AND DATE_ADD(a.start_at,INTERVAL ? HOUR)=b.start_at
            WHERE a.event_id=? AND b.event_id<>?""",hours,id,id)==0,"新时段存在裁判冲突，请选择其他时间");
        var slots=Reservations.load(s,id,0,false);
        for(var row:fixtures)slots.reserve((String)row.get("id"),(String)row.get("referee_id"),
            java.time.OffsetDateTime.parse((String)row.get("start_at")).toLocalDateTime().plusHours(hours));
        s.db.update("UPDATE t_event SET start_at=? WHERE id=?",start,id);
        s.db.update("UPDATE t_match SET start_at=DATE_ADD(start_at,INTERVAL ? HOUR),version=version+1 WHERE event_id=? ORDER BY start_at DESC",hours,id);
        s.db.update("DELETE c FROM t_checkin c JOIN t_match m ON m.id=c.match_id WHERE m.event_id=?",id);
        s.audit("赛程延期","赛事 #"+id,old,start,reason);
        for(var row:fixtures)notifyMatch(Long.parseLong((String)row.get("id")));
    }
    private long event(long match){
        return s.db.queryForObject("SELECT COALESCE(MAX(event_id),0) FROM t_match WHERE id=?",Long.class,match);
    }
    private void notifyMatch(long id){
        bus.publishEvent(new LiveScores.Changed(id,scores.snapshot(id)));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/matches/{id}/referee")
    void replace(@PathVariable long id,@RequestBody ChangeRef form){
        s.uid("ADMIN");
        String reason=text(form.reason,200);
        check("PUBLISHED".equals(s.lock(event(id)).get("status")),"仅限已发布的赛程");
        var m=s.one("SELECT * FROM t_match WHERE id=? FOR UPDATE",id);
        check(num(m,"version")==form.version&&!"FINISHED".equals(m.get("status")),"记录已变化或已完赛，请刷新");
        check(!String.valueOf(form.referee).equals(m.get("referee_id")),"请选择其他裁判");
        check(!s.rows("SELECT id FROM t_user WHERE id=? AND role='REF' AND enabled=1 FOR UPDATE",form.referee).isEmpty(),"裁判无效");
        check(s.count("""
            SELECT COUNT(*) FROM t_match WHERE referee_id=? AND id<>?
            AND (start_at=(SELECT start_at FROM t_match WHERE id=?) OR (status='LIVE' AND ?='LIVE'))""",
            form.referee,id,id,m.get("status"))==0,"该裁判已有冲突场次");
        Reservations.load(s,event(id),id,true).reserve(String.valueOf(id),String.valueOf(form.referee),java.time.OffsetDateTime.parse((String)m.get("start_at")).toLocalDateTime());
        s.db.update("UPDATE t_match SET referee_id=?,version=version+1 WHERE id=?",form.referee,id);
        s.audit("更换裁判","场次 #"+id,m.get("referee_id"),form.referee,reason);
        notifyMatch(id);
    }

    @GetMapping("/matches/{id}/revisions")
    List<?> revisions(@PathVariable long id){
        s.uid("ADMIN");
        return s.rows("""
            SELECT r.old_version,CAST(r.games AS CHAR) winners,r.reason,r.revised_at,u.nickname
            FROM t_revision r JOIN t_user u ON r.actor_id=u.id WHERE r.match_id=? ORDER BY r.id DESC""",id);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/matches/{id}/correct")
    void correct(@PathVariable long id,@RequestBody Correction form){correct(id,form,false);}
    @Transactional(isolation=Isolation.READ_COMMITTED)
    @PostMapping("/matches/{id}/correct/preview")
    Map<String,Object> preview(@PathVariable long id,@RequestBody Correction form){return correct(id,form,true);}

    private Map<String,Object> correct(long id,Correction form,boolean preview){
        s.uid("ADMIN");
        check(s.count("SELECT COUNT(*) FROM t_match_detail WHERE match_id=?",id)==0,"已有逐局明细的历史比赛不支持手动改分");
        String reason=text(form.reason,200);
        long eid=event(id);
        var e=s.lock(eid);
        var m=s.one("SELECT * FROM t_match WHERE id=? FOR UPDATE",id);
        check(num(m,"version")==form.version,"比分版本已变化，请刷新");
        var prev=s.db.queryForList("SELECT winner_id FROM t_game WHERE match_id=? ORDER BY game_no",String.class,id);
        var wins=form.winners;
        String a=(String)m.get("team_a"),b=(String)m.get("team_b");
        check(!prev.isEmpty()&&wins!=null&&prev.size()==wins.size()&&!prev.equals(wins),"请调整已录入的局胜方");
        check(wins.stream().allMatch(t->a.equals(t)||b.equals(t)),"胜方必须为本场队伍");
        check(s.count("SELECT COUNT(*) FROM t_forfeit WHERE match_id=?",id)==0,"判负记录不能直接改分");
        int need=Competition.required(e);
        var pre=wins.subList(0,wins.size()-1);
        check(Collections.frequency(pre,a)<need&&Collections.frequency(pre,b)<need,"已经决胜后不能再有比赛");
        int x=Collections.frequency(wins,a),y=wins.size()-x;
        String winner=x==need?a:y==need?b:null;
        boolean changed=!Objects.equals(winner,m.get("winner_id"));
        var changes=new ArrayList<Map<String,Object>>();
        var summary=new LinkedHashMap<String,Object>();
        summary.put("winner",winner);summary.put("sa",x);summary.put("sb",y);summary.put("affected",changes);
        summary.put("ratingChanged",changed);
        int r=num(m,"round_no"),slot=num(m,"slot_no");
        if(changed){
            boolean multi=Competition.multi(e);
            int last=League.stages(Competition.format(e),num(e,"capacity")).size();
            check(!"DOUBLE".equals(Competition.format(e))||r!=last,"双败总决赛涉及重置决赛，请通过申诉处理");
            if(multi)check(s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND round_no>? AND status IN ('LIVE','FINISHED')",eid,r)==0,"后续轮次已有录分，不能更换晋级战队");
            if(r>=last){
                summary.put("finalChanged",true);
                if(!preview&&(winner==null)!=(m.get("winner_id")==null))s.visibility(eid,winner==null);
                if(!preview)s.db.update("UPDATE t_event SET status=?,champion_id=? WHERE id=?",winner==null?"PUBLISHED":"FINISHED",winner,eid);
            }else{
                var pairs=multi?competition.projected(eid,e,r,slot,winner,x,y):List.<League.Pair>of();
                var following=s.rows("SELECT id,slot_no,team_a,team_b,status FROM t_match WHERE event_id=? AND round_no=? ORDER BY slot_no FOR UPDATE",eid,r+1);
                for(var after:following){
                    int n=num(after,"slot_no");
                    String aa=(String)after.get("team_a"),bb=(String)after.get("team_b");
                    if(!multi){
                        if(n!=(slot+1)/2)continue;
                        if(slot%2==1)aa=winner;else bb=winner;
                    }else{
                        aa=pairs.isEmpty()?null:Long.toString(pairs.get(n-1).a());
                        bb=pairs.isEmpty()?null:Long.toString(pairs.get(n-1).b());
                    }
                    if(Objects.equals(aa,after.get("team_a"))&&Objects.equals(bb,after.get("team_b")))continue;
                    long next=Long.parseLong((String)after.get("id"));
                    check(!Set.of("LIVE","FINISHED").contains(after.get("status")),"下一轮已有比分，不能更换晋级战队");
                    var change=new LinkedHashMap<>(after);
                    change.put("nextA",aa);change.put("nextB",bb);
                    change.put("removed",s.count("SELECT COUNT(*) FROM t_checkin WHERE match_id=? AND team_id NOT IN (COALESCE(?,0),COALESCE(?,0))",next,aa,bb));
                    changes.add(change);
                    if(!preview){
                        s.db.update("DELETE FROM t_checkin WHERE match_id=? AND team_id NOT IN (COALESCE(?,0),COALESCE(?,0))",next,aa,bb);
                        s.db.update("UPDATE t_match SET team_a=?,team_b=?,version=version+1,status=? WHERE id=?",aa,bb,aa==null||bb==null?"WAITING":"READY",next);
                    }
                }
            }
            if(winner==null){
                s.one("SELECT id FROM t_user WHERE id=? FOR UPDATE",m.get("referee_id"));
                check(s.count("SELECT COUNT(*) FROM t_match WHERE referee_id=? AND status='LIVE' AND id<>?",m.get("referee_id"),id)==0,
                    "原裁判正在执裁其他比赛，暂不能恢复本场");
            }
            s.rows("SELECT id FROM t_team WHERE id IN (?,?) ORDER BY id FOR UPDATE",a,b);
            if(m.get("winner_id")!=null){
                check(s.count("""
                    SELECT COUNT(*) FROM t_rating_change h JOIN t_rating_change later ON later.team_id=h.team_id
                    WHERE h.match_id=? AND (later.settled_at>h.settled_at OR
                       (later.settled_at=h.settled_at AND later.match_id>h.match_id))""",id)==0,
                       "战队已有后续积分结算，不能直接修改本场胜负");
                if(!preview)check(s.db.update("DELETE FROM t_rating_change WHERE match_id=?",id)==2,"积分流水不完整，已取消本次修正");
            }
            if(!preview&&winner!=null)scores.settle(id,m,winner);
        }
        if(preview)return summary;
        for(int i=0;i<wins.size();i++)
            s.db.update("UPDATE t_game SET winner_id=? WHERE match_id=? AND game_no=?",wins.get(i),id,i+1);
        s.db.update("""
            UPDATE t_match SET winner_id=?,status=?,finished_at=IF(? IS NULL,NULL,COALESCE(finished_at,NOW())),
              version=version+1 WHERE id=?""",winner,winner==null?"LIVE":"FINISHED",winner,id);
        s.db.update("""
            INSERT INTO t_revision(match_id,old_version,games,actor_id,reason)
            VALUES(?,?,?,?,?)""",id,form.version,"[\""+String.join("\",\"",prev)+"\"]",s.uid(),reason);
        for(var change:changes)notifyMatch(Long.parseLong((String)change.get("id")));
        s.audit("比分纠错","场次 #"+id,prev,wins,reason);
        notifyMatch(id);
        return summary;
    }
}
