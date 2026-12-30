package cn.shishan.arena;

import java.util.*;
import java.time.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena")
class Tournament {
    private final Store s;
    private final Competition competition;
    Tournament(Store s,Competition competition){this.s=s;this.competition=competition;}
    record Form(String name,String game,int capacity,LocalDateTime deadline,LocalDateTime start,String format,Integer bestOf,Integer hours,Integer rest,String venue,String equipment){}
    record Slot(long referee,LocalDateTime start){}
    @GetMapping("/admin")
    Map<String,Object> admin(){
        s.uid("ADMIN");
        return Map.of("events",s.rows("""
            SELECT e.id,name,p.venue,p.equipment,COALESCE(p.hours,1) hours,COALESCE(p.rest,0) rest,IF(c.event_id IS NULL,status,'CANCELLED') status,game_code,capacity,deadline,start_at,c.reason,o.rules,o.prizes,o.bulletin,COALESCE(o.format,'SINGLE') format,COALESCE(o.best_of,3) best_of
            FROM t_event e LEFT JOIN t_resource_plan p ON p.event_id=e.id LEFT JOIN t_event_options o ON e.id=o.event_id LEFT JOIN t_cancelled_event c ON e.id=c.event_id ORDER BY e.id DESC"""),
            "appeals",s.rows("""
                SELECT a.*,u.nickname,e.name,t.team_name FROM t_appeal a JOIN t_user u ON u.id=a.user_id
                JOIN t_match m ON m.id=a.match_id JOIN t_event e ON e.id=m.event_id
                JOIN t_entry x ON x.event_id=e.id AND x.status='APPROVED' AND x.team_id IN (m.team_a,m.team_b)
                JOIN t_entry_player p ON p.entry_id=x.id AND p.user_id=u.id JOIN t_team t ON t.id=x.team_id
                ORDER BY a.id DESC"""),
            "refs",s.rows("SELECT id,nickname FROM t_user WHERE role='REF' AND enabled=1"),
            "matches",s.rows(ScoreBoard.QUERY+" WHERE "+ScoreBoard.ACTIVE+" ORDER BY m.event_id DESC,m.round_no,m.slot_no"),
            "trend",s.rows("""
              WITH RECURSIVE days(d) AS (SELECT CURDATE()-INTERVAL 6 DAY UNION ALL SELECT d+INTERVAL 1 DAY FROM days WHERE d<CURDATE())
              SELECT DATE_FORMAT(d,'%m.%d') dayLabel,DATE_FORMAT(d,'%Y-%m-%d') dayKey,(SELECT COUNT(*) FROM t_entry WHERE DATE(submitted_at)=d) total FROM days ORDER BY d"""));
    }
    static void valid(LocalDateTime deadline, LocalDateTime start){
        check(deadline!=null && start!=null && deadline.isAfter(LocalDateTime.now(ZoneId.of("Asia/Shanghai"))) &&
            start.isAfter(deadline) && start.getMinute()==0 && start.getSecond()==0,"截止时间须晚于当前时间，开赛时间需在截止后且为整点");
    }
    @Transactional @PostMapping("/events")
    Map<String,String> create(@RequestBody Form f){
        String id=s.uid("ADMIN");
        valid(f.deadline,f.start);
        check(Set.of(4,8,16,32).contains(f.capacity),"队伍数量须为 4、8、16 或 32");
        String format=Objects.requireNonNullElse(f.format,"SINGLE");
        int bo=Objects.requireNonNullElse(f.bestOf,3);
        check(Set.of("SINGLE","DOUBLE","GROUP","SWISS").contains(format)&&Set.of(1,3,5).contains(bo),"无效赛制");
        s.db.update("INSERT INTO t_event(name,game_code,capacity,deadline,start_at,creator_id) VALUES(?,?,?,?,?,?)",
            text(f.name,80),game(f.game),f.capacity,f.deadline,f.start,id);
        long created=s.inserted();
        s.db.update("INSERT INTO t_event_options(event_id,format,best_of) VALUES(?,?,?)",created,format,bo);
        int hours=Objects.requireNonNullElse(f.hours,bo==1?1:bo==3?2:3);
        int rest=Objects.requireNonNullElse(f.rest,0);
        String venue=Objects.toString(f.venue,"").strip(), equipment=Objects.toString(f.equipment,"").strip();
        check(hours>=1&&hours<=8&&rest>=0&&rest<=4&&venue.length()<=50&&equipment.length()<=120,"请检查预留时间、场地与设备");
        s.db.update("INSERT INTO t_resource_plan VALUES(?,?,?,?,?)",created,venue,equipment,hours,rest);
        s.audit("创建草稿",f.name+" #"+created,null,f.capacity+" 支战队",null);
        return Map.of("id",String.valueOf(created));
    }
    @Transactional @PostMapping("/events/{id}/open")
    void publish(@PathVariable long id){
        s.uid("ADMIN");
        check(s.db.update("UPDATE t_event SET status='OPEN' WHERE id=? AND status='DRAFT' AND deadline>NOW()",id)==1,"请先检查草稿及报名时间");
        s.visibility(id,true);
        s.audit("开放报名","赛事 #"+id,"草稿","报名中",null);
    }
    @Transactional @PostMapping("/events/{id}/extend")
    void extend(@PathVariable long id,@RequestBody Form f){
        s.uid("ADMIN");
        valid(f.deadline,f.start);
        var old=s.lock(id);
        check(s.db.update("""
           UPDATE t_event SET deadline=?,start_at=? WHERE id=? AND status IN ('DRAFT','OPEN')
           AND (status='DRAFT' OR deadline<?)""",f.deadline,f.start,id,f.deadline)==1,"只可在编排前延期");
        s.audit("调整赛期","赛事 #"+id,old.get("deadline")+" / "+old.get("start_at"),f.deadline+" / "+f.start,null);
    }
    @Transactional @PostMapping("/events/{id}/draw")
    void draw(@PathVariable long id){
        s.uid("ADMIN");
        var e=s.lock(id);
        check("OPEN".equals(e.get("status")) && s.count("SELECT COUNT(*) FROM t_event WHERE id=? AND deadline<=NOW()",id)==1,"请在报名截止后抽签");
        check(s.count("SELECT COUNT(*) FROM t_entry WHERE event_id=? AND status='PENDING'",id)==0,"还有待审核的报名");
        var teams=s.db.queryForList("SELECT team_id FROM t_entry WHERE event_id=? AND status='APPROVED' ORDER BY team_id",Long.class,id);
        int missing=num(e,"capacity")-teams.size();
        check(missing==0,"还缺 "+missing+" 支战队，请延长报名时间");
        Collections.shuffle(teams);
        competition.draw(id,e,teams);
        s.db.update("UPDATE t_event SET status='DRAWN' WHERE id=?",id);
        s.audit("随机抽签","赛事 #"+id,null,teams,null);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/matches/{id}/slot")
    void schedule(@PathVariable long id,@RequestBody Slot slot){
        s.uid("ADMIN");
        check(slot.start!=null && slot.start.getMinute()==0 && slot.start.getSecond()==0,"请按整点排期");
        var m=s.one("SELECT event_id,round_no,slot_no FROM t_match WHERE id=?",id);
        long eid=Long.parseLong(m.get("event_id").toString());
        var event=s.lock(eid);
        check("DRAWN".equals(event.get("status")),"赛程已锁定");
        check(s.count("SELECT COUNT(*) FROM t_user WHERE id=? AND role='REF' AND enabled=1",slot.referee)==1,"裁判不可用");
        check(s.count("SELECT COUNT(*) FROM t_event WHERE id=? AND start_at<=?",eid,slot.start)==1,"早于赛事开始时间");
        var occupied=s.rows("""
            SELECT e.name,m.round_no,m.slot_no,u.nickname FROM t_match m
            JOIN t_event e ON e.id=m.event_id JOIN t_user u ON u.id=m.referee_id
            WHERE m.referee_id=? AND m.start_at=? AND m.id<>?""",slot.referee,slot.start,id);
        if(!occupied.isEmpty()){
            var busy=occupied.getFirst();
            check(false,"裁判 "+busy.get("nickname")+" 在 "+slot.start.toString().replace('T',' ')+
                " 已安排《"+busy.get("name")+"》第 "+busy.get("round_no")+" 轮第 "+busy.get("slot_no")+" 场");
        }
        var slots=Reservations.load(s,eid,id,true);
        slots.reserve(String.valueOf(id),String.valueOf(slot.referee),slot.start);
        int round=num(m,"round_no"),pos=num(m,"slot_no");
        if(Competition.multi(event)){
            check(s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND ((round_no<? AND (start_at IS NULL OR start_at>?)) OR (round_no>? AND start_at<?))",eid,round,slot.start.minusHours(slots.step()),round,slot.start.plusHours(slots.step()))==0,"请先排完前序轮次，并为每轮预留时间");
        }else if(round>1)check(s.count("""
           SELECT COUNT(*) FROM t_match WHERE event_id=? AND round_no=? AND slot_no IN (?,?)
             AND DATE_ADD(start_at,INTERVAL ? HOUR)<=?""",eid,round-1,pos*2-1,pos*2,slots.step(),slot.start)==2,"请先排好前两场，并预留比赛及休息时间");
        if(!Competition.multi(event))check(s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND round_no=? AND slot_no=? AND start_at<?",
            eid,round+1,(pos+1)/2,slot.start.plusHours(slots.step()))==0,"后续轮次时间冲突");
        s.db.update("UPDATE t_match SET referee_id=?,start_at=?,status=IF(team_b IS NULL,'WAITING','READY') WHERE id=?",slot.referee,slot.start,id);
        s.audit("手动排期","场次 #"+id,null,slot.start+" · 裁判 #"+slot.referee,null);
    }
    private List<FixturePlanner.Assignment> plan(long id) {
        s.uid("ADMIN");
        var event=s.lock(id);
        check("DRAWN".equals(event.get("status")),"仅可为已抽签且未发布的赛事排期");
        var opening=OffsetDateTime.parse(event.get("start_at").toString()).toLocalDateTime();
        var fixtures=s.db.query("""
            SELECT id,round_no,slot_no,referee_id,start_at FROM t_match WHERE event_id=?
            """,(r,n)->new FixturePlanner.Fixture(r.getString(1),r.getInt(2),r.getInt(3),
                r.getString(4),r.getObject(5,LocalDateTime.class)),id);
        check(fixtures.size()==League.stages(Competition.format(event),num(event,"capacity")).stream().mapToInt(League.Stage::size).sum(),"场次数量与赛事规模不符");
        var referees=s.db.queryForList("SELECT id FROM t_user WHERE enabled=1 AND role='REF' ORDER BY id",String.class);
        return FixturePlanner.plan(opening,fixtures,referees,Reservations.load(s,id,0,false),Competition.multi(event));
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/events/{id}/schedule/preview")
    List<FixturePlanner.Assignment> preview(@PathVariable long id) {
        return plan(id);
    }
    @Transactional(isolation=Isolation.READ_COMMITTED) @PostMapping("/events/{id}/schedule")
    void apply(@PathVariable long id,@RequestBody List<FixturePlanner.Assignment> preview) {
        var current=plan(id);
        check(current.equals(preview),"排期条件已变更，请刷新后重新预览");
        for (var m:current) {
            if (m.fixed()) continue;
            check(s.db.update("""
                UPDATE t_match SET referee_id=?,start_at=?,status=IF(team_b IS NULL,'WAITING','READY')
                WHERE id=? AND event_id=? AND start_at IS NULL""",m.referee(),m.start(),m.id(),id)==1,
                "该场次已排期，请刷新后重新预览");
        }
        s.audit("自动排期","赛事 #"+id,null,current.stream().filter(m->!m.fixed()).count()+" 场新增",null);
    }
    @Transactional @PostMapping("/events/{id}/publish")
    void release(@PathVariable long id){
        s.uid("ADMIN");
        check("DRAWN".equals(s.lock(id).get("status")),"请先抽签");
        check(s.count("""
           SELECT COUNT(*) FROM t_match m LEFT JOIN t_user u ON m.referee_id=u.id
           WHERE m.event_id=? AND (start_at IS NULL OR u.id IS NULL OR u.enabled=0 OR u.role<>'REF')""",id)==0,"请先给全部场次安排时间和有效裁判");
        s.db.update("UPDATE t_event SET status='PUBLISHED' WHERE id=?",id);
        s.audit("发布赛程","赛事 #"+id,"已抽签","已发布",null);
    }
    @GetMapping("/events/{id}")
    Map<String,Object> detail(@PathVariable long id){
        var e=s.one("""
          SELECT e.id,e.name,e.deadline,e.start_at,e.status,e.capacity,t.team_name champion,COALESCE(o.format,'SINGLE') format,COALESCE(o.best_of,3) best_of,o.rules,o.prizes,o.bulletin,o.seeds,
           (SELECT COUNT(*) FROM t_entry x WHERE x.event_id=e.id AND x.status='PENDING') pending,
           (e.status='OPEN' AND NOW()<e.deadline) accepting
          FROM t_event e LEFT JOIN t_event_options o ON o.event_id=e.id LEFT JOIN t_team t ON t.id=e.champion_id
          WHERE e.id=? AND e.status<>'DRAFT' AND NOT EXISTS(SELECT 1 FROM t_cancelled_event c WHERE c.event_id=e.id)""",id);
        e.put("teams",s.rows("""
           SELECT t.team_name name,t.id,(SELECT revision FROM t_art WHERE kind='team' AND owner_id=t.id) crest,(SELECT GROUP_CONCAT(nickname ORDER BY user_id SEPARATOR ' · ')
           FROM t_entry_player p WHERE p.entry_id=x.id) players FROM t_entry x JOIN t_team t ON x.team_id=t.id
           WHERE x.event_id=? AND x.status='APPROVED' ORDER BY x.id""",id));
        return e;
    }
    @GetMapping("/ranking")
    List<?> ranking(){
        return s.rows("""
         SELECT t.id,t.game_code game,t.team_name name,1500+COALESCE(SUM(r.delta),0) points,
           COUNT(r.team_id) played,COUNT(IF(m.winner_id=t.id,1,NULL)) wins,
           (SELECT delta FROM t_rating_change h WHERE h.team_id=t.id ORDER BY h.settled_at DESC,h.match_id DESC LIMIT 1) last_delta
         FROM t_team t LEFT JOIN t_rating_change r ON r.team_id=t.id LEFT JOIN t_match m ON m.id=r.match_id
         GROUP BY t.id ORDER BY points DESC,played DESC,t.id""");
    }
}
