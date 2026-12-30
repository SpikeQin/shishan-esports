package cn.shishan.arena;

import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena")
class Teams {
    private final Store s;
    Teams(Store s){this.s=s;}
    record NewTeam(String name,String game){}
    record Decision(boolean approve,String reason){}
    record Entry(long eventId,long teamId,List<Long> players){}

    @GetMapping("/teams")
    @Transactional(readOnly=true)
    public List<?> list(){
        var teams=s.listRows("""
            SELECT t.id,t.team_name name,t.game_code game,t.captain_id,tag.tag,
              art.revision crest,
              (u.enabled=1 AND u.role='STUDENT' AND r.team_id IS NULL) recruiting,r.retired_at
            FROM t_team t JOIN t_user u ON t.captain_id=u.id LEFT JOIN t_retired_team r ON r.team_id=t.id
            LEFT JOIN t_team_tag tag ON tag.team_id=t.id
            LEFT JOIN t_art art ON art.kind='team' AND art.owner_id=t.id ORDER BY t.id""");
        var players=s.listRows("""
             SELECT m.team_id,m.user_id,u.nickname FROM t_team_member m JOIN t_user u ON u.id=m.user_id
             WHERE m.status='JOINED' ORDER BY m.user_id
             """);
        var entries=s.listRows("""
            SELECT x.team_id,x.event_id,p.user_id,p.nickname FROM t_entry x
            JOIN t_event e ON e.id=x.event_id LEFT JOIN t_entry_player p ON p.entry_id=x.id
            WHERE x.status='APPROVED' AND e.status<>'DRAFT'
            AND NOT EXISTS(SELECT 1 FROM t_cancelled_event c WHERE c.event_id=e.id)
            ORDER BY x.event_id,p.user_id""");
        var byTeam=java.util.stream.Collectors.groupingBy((Map<String,Object> row)->row.get("team_id"));
        var members=players.stream().collect(byTeam);
        var registered=new HashMap<Object,List<Map<String,Object>>>();
        var editions=new HashMap<Object,Set<Object>>();
        for(var row:entries){
            Object id=row.get("team_id");
            editions.computeIfAbsent(id,k->new LinkedHashSet<>()).add(row.get("event_id"));
            if(row.get("user_id")!=null)registered.computeIfAbsent(id,k->new ArrayList<>()).add(row);
        }
        for(var t:teams){
            var id=t.get("id");
            t.put("roster",registered.getOrDefault(id,List.of()));
            t.put("players",members.getOrDefault(id,List.of()));
            t.put("eventIds",editions.getOrDefault(id,Set.of()));
        }
        return teams;
    }
    @GetMapping("/mine")
    Map<String,Object> mine(){
        String id=s.uid();
        return Map.of("avatar",s.db.queryForObject("SELECT COALESCE(MAX(revision),0) FROM t_art WHERE kind='avatar' AND owner_id=?",Long.class,id),
            "invites",s.rows("""
            SELECT i.team_id,i.sent_at,t.team_name FROM t_invite i JOIN t_team t ON i.team_id=t.id AND i.sender_id=t.captain_id
            JOIN t_user u ON u.id=i.sender_id LEFT JOIN t_retired_team retired ON retired.team_id=i.team_id
            WHERE i.user_id=? AND retired.team_id IS NULL AND u.enabled=1 AND u.role='STUDENT'
            AND NOT EXISTS(SELECT 1 FROM t_team_member m WHERE m.user_id=i.user_id AND i.team_id=m.team_id AND m.status='JOINED')
            ORDER BY i.sent_at DESC""",id),
            "appeals",s.rows("SELECT * FROM t_appeal WHERE user_id=? ORDER BY id DESC",id),"requests",s.rows("""
            SELECT m.team_id,m.user_id,u.nickname,t.team_name,m.applied_at FROM t_team_member m
            JOIN t_team t ON t.id=m.team_id JOIN t_user u ON m.user_id=u.id
            WHERE t.captain_id=? AND m.status='PENDING'""",id),
            "applied",s.rows("SELECT team_id,status,decided_at FROM t_team_member WHERE user_id=?",id),
            "entries",s.rows("""
                SELECT t.team_name,e.name,x.id,x.team_id,x.event_id,IF(c.event_id IS NULL,x.status,'CANCELLED') status,
                 COALESCE(c.reason,x.reason) reason,x.submitted_at,x.reviewed_at,
                 (x.captain_id=? AND x.active_flag=1 AND e.status='OPEN' AND e.deadline>NOW() AND c.event_id IS NULL) withdrawable
                FROM t_entry x LEFT JOIN t_cancelled_event c ON x.event_id=c.event_id
                JOIN t_team t ON t.id=x.team_id JOIN t_event e ON e.id=x.event_id
                WHERE x.captain_id=? OR EXISTS(SELECT 1 FROM t_entry_player p WHERE p.entry_id=x.id AND p.user_id=?)
                UNION ALL
                SELECT t.team_name,e.name,w.id,w.team_id,w.event_id,'WITHDRAWN',NULL,w.submitted_at,w.withdrawn_at,0
                FROM t_withdrawn_entry w JOIN t_team t ON t.id=w.team_id JOIN t_event e ON e.id=w.event_id
                WHERE JSON_CONTAINS_PATH(w.roster,'one',CONCAT('$."',?,'"'))
                ORDER BY id DESC""",id,id,id,id));
    }
    @Transactional @PostMapping("/teams")
    Map<String,String> create(@RequestBody NewTeam t){
        String id=s.uid("STUDENT");
        s.db.update("INSERT INTO t_team(game_code,team_name,captain_id) VALUES(?,?,?)",game(t.game),text(t.name,40),id);
        long team=s.inserted();
        s.db.update("INSERT INTO t_team_member VALUES(?,?,'JOINED',NOW(),NOW())",team,id);
        return Map.of("id",Long.toString(team));
    }
    @Transactional @PostMapping("/teams/{team}/join")
    void join(@PathVariable long team){
        String id=s.uid("STUDENT");
        check(num(s.one("SELECT u.enabled FROM t_team t JOIN t_user u ON t.captain_id=u.id WHERE t.id=? AND u.role='STUDENT' FOR UPDATE",team),"enabled")==1,"此战队不开放申请");
        check(s.rows("SELECT team_id FROM t_retired_team WHERE team_id=? FOR UPDATE",team).isEmpty(),"该战队已解散");
        check(s.count("SELECT COUNT(*) FROM t_team_member WHERE team_id=? AND user_id=? AND status IN ('PENDING','JOINED')",team,id)==0,"已在队内或已提交申请");
        s.db.update("""
            INSERT INTO t_team_member(team_id,user_id) VALUES(?,?)
            ON DUPLICATE KEY UPDATE status='PENDING',applied_at=NOW(),decided_at=NULL""",team,id);
    }
    @Transactional @PostMapping("/teams/{team}/members/{user}")
    void decide(@PathVariable long team,@PathVariable long user,@RequestBody Decision body){
        owner(s.uid().equals(s.one("SELECT captain_id FROM t_team WHERE id=? FOR UPDATE",team).get("captain_id")));
        check(s.db.update("UPDATE t_team_member SET status=?,decided_at=NOW() WHERE team_id=? AND user_id=? AND status='PENDING'",
          body.approve?"JOINED":"REJECTED",team,user)==1,"申请已处理");
    }
    @Transactional @DeleteMapping("/teams/{team}/members/{user}")
    void leave(@PathVariable long team,@PathVariable long user){
        String id=s.uid();
        var t=s.one("SELECT captain_id FROM t_team WHERE id=? FOR UPDATE",team);
        owner(id.equals(t.get("captain_id"))||id.equals(String.valueOf(user)));
        check(!String.valueOf(user).equals(t.get("captain_id")),"队长不能离队");
        s.db.update("UPDATE t_team_member SET status='LEFT',decided_at=NOW() WHERE team_id=? AND user_id=? AND status='JOINED'",team,user);
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED) @PostMapping("/entries")
    Map<String,String> enter(@RequestBody Entry e){
        String id=s.uid("STUDENT");
        var event=s.lock(e.eventId);
        check(s.count("SELECT COUNT(*) FROM t_event WHERE id=? AND status='OPEN' AND deadline>NOW()",e.eventId)==1,"报名已截止");
        var t=s.one("SELECT * FROM t_team WHERE id=? FOR UPDATE",e.teamId);
        check(s.count("SELECT COUNT(*) FROM t_retired_team WHERE team_id=?",e.teamId)==0,"该战队已解散");
        owner(id.equals(t.get("captain_id")));
        check(t.get("game_code").equals(event.get("game_code")),"战队项目不符");
        check(e.players!=null && e.players.size()==5 && !e.players.contains(null) && new HashSet<>(e.players).size()==5
            && e.players.contains(Long.valueOf(id)),"请选择队长和四位不同的队员");
        check(s.count("SELECT COUNT(*) FROM t_entry WHERE event_id=? AND active_flag=1",e.eventId)<num(event,"capacity"),"报名已满");
        check(s.count("SELECT COUNT(*) FROM t_entry WHERE event_id=? AND team_id=? AND active_flag=1",e.eventId,e.teamId)==0,"本队已经报名");
        s.db.update("INSERT INTO t_entry(event_id,team_id,captain_id) VALUES(?,?,?)",e.eventId,e.teamId,id);
        long entry=s.inserted();
        for(long player:e.players){
            var member=s.one("""
                SELECT u.nickname, CASE WHEN u.password_hash='!' AND u.role='STUDENT'
                  AND u.student_no=CONCAT('PLAYER-',u.id) THEN 1 ELSE u.enabled END AS eligible
                FROM t_team_member m JOIN t_user u ON m.user_id=u.id
              WHERE m.team_id=? AND m.user_id=? AND m.status='JOINED'""",e.teamId,player);
              // Imported roster members can play without a login. Suspended accounts stay ineligible.
              check(num(member,"eligible")==1,"队员已停用");
            check(s.count("SELECT COUNT(*) FROM t_entry_player WHERE event_id=? AND user_id=? AND active_flag=1",e.eventId,player)==0,member.get("nickname")+" 已代表其他战队报名");
            s.db.update("INSERT INTO t_entry_player VALUES(?,?,?,?,1)",entry,player,e.eventId,member.get("nickname"));
        }
        return Map.of("id",String.valueOf(entry));
    }
    @GetMapping("/entries")
    List<?> entries(){
        s.uid("ADMIN");
        return s.rows("""
          SELECT x.id,x.event_id,e.name,t.team_name,IF(c.event_id IS NULL,x.status,'CANCELLED') status,
            COALESCE(c.reason,x.reason) reason,x.submitted_at,
            (SELECT GROUP_CONCAT(nickname ORDER BY user_id SEPARATOR ' · ') FROM t_entry_player WHERE entry_id=x.id) players
          FROM t_entry x JOIN t_team t ON x.team_id=t.id JOIN t_event e ON e.id=x.event_id
          LEFT JOIN t_cancelled_event c ON c.event_id=e.id
          UNION ALL
          SELECT w.id,w.event_id,e.name,t.team_name,'WITHDRAWN',NULL,w.submitted_at,
           (SELECT GROUP_CONCAT(j.player SEPARATOR ' · ') FROM JSON_TABLE(JSON_EXTRACT(w.roster,'$.*'),'$[*]' COLUMNS(player VARCHAR(32) PATH '$')) j)
          FROM t_withdrawn_entry w JOIN t_event e ON w.event_id=e.id JOIN t_team t ON w.team_id=t.id
          ORDER BY id DESC""");
    }
    @Transactional @PostMapping("/entries/{entry}/review")
    void review(@PathVariable long entry,@RequestBody Decision d){
        String reviewer=s.uid("ADMIN");
        long event=s.db.queryForObject("SELECT COALESCE(MAX(event_id),0) FROM t_entry WHERE id=?",Long.class,entry);
        check("OPEN".equals(s.lock(event).get("status")),"已编排赛程");
        check(s.db.update("""
            UPDATE t_entry SET status=?,active_flag=?,reviewer_id=?,reviewed_at=NOW(),reason=?
            WHERE id=? AND status='PENDING'""",d.approve?"APPROVED":"REJECTED",d.approve?1:null,reviewer,
            d.approve?null:text(d.reason,200),entry)==1,"申请已处理");
        if(!d.approve)s.db.update("UPDATE t_entry_player SET active_flag=NULL WHERE entry_id=?",entry);
        s.audit(d.approve?"通过报名":"驳回报名","报名 #"+entry,"待审核",d.approve?"已通过":"已驳回",d.approve?null:d.reason.strip());
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    @PostMapping("/entries/{entry}/withdraw")
    void withdraw(@PathVariable long entry){
        String actor=s.uid("STUDENT");
        long event=Long.parseLong(s.one("SELECT event_id FROM t_entry WHERE id=?",entry).get("event_id").toString());
        check("OPEN".equals(s.lock(event).get("status")),"赛事已锁定");
        var item=s.one("SELECT captain_id,status FROM t_entry WHERE id=? FOR UPDATE",entry);
        owner(actor.equals(item.get("captain_id")));
        check(s.db.update("""
            INSERT INTO t_withdrawn_entry(id,event_id,team_id,captain_id,submitted_at,previous_status,roster)
            SELECT x.id,x.event_id,x.team_id,x.captain_id,x.submitted_at,x.status,
             (SELECT JSON_OBJECTAGG(CAST(user_id AS CHAR),nickname) FROM t_entry_player WHERE entry_id=x.id)
            FROM t_entry x JOIN t_event e ON x.event_id=e.id
            WHERE x.id=? AND e.deadline>NOW() AND x.active_flag=1""",entry)==1,"报名已截止或失效");
        s.db.update("DELETE FROM t_entry_player WHERE entry_id=?",entry);
        s.db.update("DELETE FROM t_entry WHERE id=?",entry);
        s.audit("撤回报名","报名 #"+entry,item.get("status"),"已撤回",null);
    }
    record Batch(List<Long> ids,boolean approve,String reason){}
    @Transactional @PostMapping("/entries/batch")
    public void batch(@RequestBody Batch batch){
        s.uid("ADMIN");
        check(batch.ids!=null&&!batch.ids.isEmpty()&&batch.ids.size()<=100,"请勾选 1 至 100 条报名");
        batch.ids.stream().distinct().sorted().forEach(id->review(id,new Decision(batch.approve,batch.reason)));
    }
    record Transfer(long userId){}
    @Transactional @PostMapping("/teams/{team}/captain")
    void transfer(@PathVariable long team,@RequestBody Transfer next){
        String actor=s.uid("STUDENT");
        owner(actor.equals(s.one("SELECT captain_id FROM t_team WHERE id=? FOR UPDATE",team).get("captain_id")));
        check(next.userId!=Long.parseLong(actor) && s.count("""
           SELECT COUNT(*) FROM t_team_member m JOIN t_user u ON u.id=m.user_id
           WHERE team_id=? AND user_id=? AND m.status='JOINED' AND u.role='STUDENT' AND u.enabled=1""",team,next.userId)==1,
           "请选择队内其他有效学生");
        s.db.update("DELETE FROM t_invite WHERE team_id=?",team);
        s.db.update("UPDATE t_team SET captain_id=? WHERE id=?",next.userId,team);
        s.audit("转让队长","战队 #"+team,actor,next.userId,"已提交的参赛名单保持不变");
    }
    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    @PostMapping("/teams/{team}/retire")
    void retire(@PathVariable long team){
        String actor=s.uid("STUDENT");
        var t=s.one("SELECT captain_id,team_name FROM t_team WHERE id=? FOR UPDATE",team);
        owner(actor.equals(t.get("captain_id")));
        check(s.count("""
          SELECT COUNT(*) FROM t_entry x JOIN t_event e ON x.event_id=e.id
          LEFT JOIN t_cancelled_event c ON c.event_id=e.id
          WHERE x.team_id=? AND x.active_flag=1 AND e.status<>'FINISHED' AND c.event_id IS NULL""",team)==0,
          "仍有未结束的赛事，请先撤回报名或等待完赛");
        s.db.update("INSERT INTO t_retired_team(team_id) VALUES(?)",team);
        s.db.update("UPDATE t_team_member SET status='LEFT',decided_at=NOW() WHERE team_id=? AND status IN ('JOINED','PENDING')",team);
        s.audit("解散战队",t.get("team_name")+" #"+team,"现役","解散",null);
    }
}
