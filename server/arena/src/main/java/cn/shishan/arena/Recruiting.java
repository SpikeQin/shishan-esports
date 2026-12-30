package cn.shishan.arena;

import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena")
class Recruiting {
    final Store s;
    Recruiting(Store s){this.s=s;}
    record Card(String game,String role,int level,String time,String bio,boolean visible){}
    record Target(long userId){}
    record Answer(boolean accept){}
    void validate(Card c){
        check(c.level>=1&&c.level<=5&&Set.of("不限","工作日晚","周末","白天").contains(c.time),"请检查段位及时间");
        text(c.role,40);check(c.bio!=null&&c.bio.length()<=180,"简介限 180 字");
    }
    Map<String,Object> captain(long team){
        String actor=s.uid("STUDENT");
        var t=s.one("""
          SELECT t.captain_id,t.game_code FROM t_team t LEFT JOIN t_retired_team r ON r.team_id=t.id
          WHERE t.id=? AND r.team_id IS NULL FOR UPDATE""",team);
        owner(actor.equals(t.get("captain_id")));return t;
    }
    @Transactional @PutMapping("/player-card")
    void card(@RequestBody Card c){
        String id=s.uid("STUDENT");validate(c);
        s.db.update("""
          INSERT INTO t_player_card VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE game_code=VALUES(game_code),
          specialty=VALUES(specialty),level=VALUES(level),available=VALUES(available),bio=VALUES(bio),visible=VALUES(visible)""",
          id,game(c.game),c.role.strip(),c.level,c.time,c.bio.strip(),c.visible);
    }
    @Transactional @PutMapping("/teams/{team}/recruit")
    void publish(@PathVariable long team,@RequestBody Card c){
        captain(team);
        if(!c.visible){s.db.update("DELETE FROM t_recruit WHERE team_id=?",team);return;}
        validate(c);
        s.db.update("""
          INSERT INTO t_recruit(team_id,need,level,available,description) VALUES(?,?,?,?,?)
          ON DUPLICATE KEY UPDATE need=VALUES(need),level=VALUES(level),available=VALUES(available),description=VALUES(description)""",
          team,c.role.strip(),c.level,c.time,c.bio.strip());
    }
    @GetMapping("/recruiting")
    Map<String,Object> directory(){
        String id=s.uid("STUDENT");
        return Map.of("cards",s.rows("""
          SELECT u.id,u.nickname,c.game_code game,c.specialty,c.level,c.available,c.bio,c.visible
          FROM t_player_card c JOIN t_user u ON u.id=c.user_id
          WHERE (c.visible=1 OR u.id=?) AND u.enabled=1 AND u.role='STUDENT' ORDER BY u.id""",id),
          "posts",s.rows("""
          SELECT r.* FROM t_recruit r JOIN t_team t ON t.id=r.team_id JOIN t_user u ON t.captain_id=u.id
          LEFT JOIN t_retired_team x ON x.team_id=t.id WHERE x.team_id IS NULL AND u.enabled=1 AND u.role='STUDENT'
          ORDER BY r.updated DESC"""),
          "invites",s.rows("""
          SELECT i.team_id,i.user_id,i.sent_at,u.nickname FROM t_invite i JOIN t_team t ON t.id=i.team_id
          JOIN t_user u ON u.id=i.sender_id LEFT JOIN t_retired_team r ON r.team_id=t.id
          WHERE i.sender_id=t.captain_id AND r.team_id IS NULL AND (i.user_id=? OR i.sender_id=?)
          AND NOT EXISTS(SELECT 1 FROM t_team_member m WHERE m.team_id=i.team_id AND m.user_id=i.user_id AND m.status='JOINED')""",id,id));
    }
    @Transactional @PostMapping("/teams/{team}/invite")
    void invite(@PathVariable long team,@RequestBody Target target){
        var t=captain(team);
        check(s.count("""
          SELECT COUNT(*) FROM t_player_card c JOIN t_user u ON u.id=c.user_id WHERE c.user_id=?
          AND c.visible=1 AND c.game_code=? AND u.enabled=1 AND u.role='STUDENT' AND NOT EXISTS(
          SELECT 1 FROM t_team_member m WHERE m.team_id=? AND m.user_id=c.user_id AND m.status='JOINED')""",
          target.userId,t.get("game_code"),team)>0,"选手未开放邀请、项目不符或已加入");
        s.db.update("""
          INSERT INTO t_invite(team_id,user_id,sender_id) VALUES(?,?,?)
          ON DUPLICATE KEY UPDATE sender_id=VALUES(sender_id),sent_at=NOW()""",team,target.userId,s.uid());
    }
    @Transactional @PostMapping("/teams/{team}/answer")
    void answer(@PathVariable long team,@RequestBody Answer body){
        String actor=s.uid("STUDENT");
        var t=s.one("""
          SELECT t.captain_id FROM t_team t JOIN t_user u ON u.id=t.captain_id LEFT JOIN t_retired_team r ON r.team_id=t.id
          WHERE t.id=? AND u.enabled=1 AND u.role='STUDENT' AND r.team_id IS NULL FOR UPDATE""",team);
        check(s.db.update("DELETE FROM t_invite WHERE team_id=? AND user_id=? AND sender_id=?",team,actor,t.get("captain_id"))==1,"邀请已处理或失效");
        if(body.accept)s.db.update("""
          INSERT INTO t_team_member(team_id,user_id,status,decided_at) VALUES(?,?,'JOINED',NOW())
          ON DUPLICATE KEY UPDATE status='JOINED',applied_at=NOW(),decided_at=NOW()""",team,actor);
    }
}
