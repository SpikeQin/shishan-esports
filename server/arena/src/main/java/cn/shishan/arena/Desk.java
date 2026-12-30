package cn.shishan.arena;

import java.util.*;
import java.io.*;
import javax.imageio.ImageIO;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import static cn.shishan.arena.Store.*;

@RestController
@RequestMapping("/arena")
class Desk {
    private static final Set<String> ART_KINDS=Set.of("team","event","avatar");
    private final Store s;
    Desk(Store store){s=store;}
    record Info(String rules,String prizes,String bulletin){}
    String field(String v,int max){return v==null||v.isBlank()?"":text(v,max);}
    @Transactional @PutMapping("/events/{id}/info")
    void update(@PathVariable long id,@RequestBody Info info){
        s.uid("ADMIN");s.lock(id);
        s.db.update("""
          INSERT INTO t_event_options(event_id,rules,prizes,bulletin) VALUES(?,?,?,?)
          ON DUPLICATE KEY UPDATE rules=VALUES(rules),prizes=VALUES(prizes),bulletin=VALUES(bulletin)""",
          id,field(info.rules,800),field(info.prizes,240),field(info.bulletin,600));
        s.audit("赛事资料","赛事 #"+id,null,"更新规则、奖品及公告",null);
    }
    @GetMapping("/art/{kind}/{id}")
    ResponseEntity<byte[]> image(@PathVariable String kind,@PathVariable long id){
        check(ART_KINDS.contains(kind),"不支持的图片类型");
        if(kind.equals("avatar"))owner(s.uid().equals(Long.toString(id)));
        if(kind.equals("event"))s.one("SELECT id FROM t_event WHERE id=? AND status<>'DRAFT' AND NOT EXISTS (SELECT 1 FROM t_cancelled_event WHERE event_id=?)",id,id);
        var data=s.one("SELECT image FROM t_art WHERE kind=? AND owner_id=?",kind,id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_PNG).body((byte[])data.get("image"));
    }
    record Picture(String png){}
    @Transactional @PutMapping("/art/{kind}/{id}")
    void upload(@PathVariable String kind,@PathVariable long id,@RequestBody Picture p) throws IOException{
        check(ART_KINDS.contains(kind),"不支持的图片类型");
        if(kind.equals("team")){
            var team=s.one("SELECT captain_id FROM t_team WHERE id=? FOR UPDATE",id);
            owner(s.uid().equals(team.get("captain_id"))||s.auth.require().role().equals("ADMIN"));
        }else if(kind.equals("avatar"))owner(s.uid().equals(Long.toString(id)));
        else{s.uid("ADMIN");s.lock(id);}
        if(p.png==null||p.png.isBlank())s.db.update("DELETE FROM t_art WHERE kind=? AND owner_id=?",kind,id);
        else{
            check(p.png.length()<2400000&&p.png.startsWith("iVBORw0KGgo"),"请使用小于 1.8 MB 的 PNG");
            byte[] raw;
            try{raw=Base64.getDecoder().decode(p.png);}catch(IllegalArgumentException e){throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST,"图片损坏");}
            check(raw.length>=33,"图片不完整");
            var input=java.nio.ByteBuffer.wrap(raw);
            int w=input.getInt(16),h=input.getInt(20);
            check(w>0&&h>0&&w<=1280&&h<=1280,"图片尺寸过大");
            var image=ImageIO.read(new ByteArrayInputStream(raw));
            check(image!=null,"图片无法解析");
            var out=new ByteArrayOutputStream();
            ImageIO.write(image,"png",out);
            s.db.update("""
              INSERT INTO t_art(kind,owner_id,image,revision) VALUES(?,?,?,?)
              ON DUPLICATE KEY UPDATE image=VALUES(image),revision=VALUES(revision)""",kind,id,out.toByteArray(),System.currentTimeMillis());
        }
        s.audit("更新图片",kind+" #"+id,null,p.png==null?"恢复默认":"上传",null);
    }
    @GetMapping("/read")
    List<String> seen(){
        return s.db.queryForList("SELECT notice_key FROM t_ack WHERE user_id=? ORDER BY created_at DESC LIMIT 500",String.class,s.uid());
    }
    @PostMapping("/read") @Transactional
    void mark(@RequestBody List<String> keys){
        String user=s.uid();check(keys.size()<=100,"通知过多");
        for(String key:keys)s.db.update("INSERT IGNORE INTO t_ack(user_id,notice_key) VALUES(?,?)",user,text(key,150));
    }
    record Reason(String reason){}
    private Map<String,Object> member(long id){
        String user=s.uid("STUDENT");
        return s.one("""
           SELECT x.team_id,m.status,m.version FROM t_match m JOIN t_entry x ON x.event_id=m.event_id AND x.team_id IN (m.team_a,m.team_b)
           JOIN t_entry_player p ON p.entry_id=x.id JOIN t_event e ON e.id=m.event_id
           WHERE x.status='APPROVED' AND p.user_id=? AND m.id=? AND e.status IN ('PUBLISHED','FINISHED')
           AND NOT EXISTS(SELECT 1 FROM t_cancelled_event WHERE event_id=e.id) FOR UPDATE""",user,id);
    }
    @PostMapping("/matches/{id}/checkin") @Transactional
    void checkin(@PathVariable long id){
        var participant=member(id);
        check("READY".equals(participant.get("status"))&&s.count("SELECT COUNT(*) FROM t_match WHERE id=? AND start_at BETWEEN NOW()-INTERVAL 30 MINUTE AND NOW()+INTERVAL 30 MINUTE",id)==1,"请在计划开赛前后 30 分钟内且首局录分前签到");
        s.db.update("INSERT IGNORE INTO t_checkin(match_id,team_id,actor_id) VALUES(?,?,?)",id,participant.get("team_id"),s.uid());
    }
    @PostMapping("/matches/{id}/appeal") @Transactional
    void appeal(@PathVariable long id,@RequestBody Reason form){
        var participant=member(id);
        check(Set.of("LIVE","FINISHED").contains(participant.get("status")),"请在录分后申诉");
        s.db.update("INSERT INTO t_appeal(match_id,user_id,reason) VALUES(?,?,?)",id,s.uid(),text(form.reason,300));
        s.audit("提交申诉","场次 #"+id,null,"待裁决",form.reason);
    }
    @PostMapping("/appeals/{id}") @Transactional
    void rule(@PathVariable long id,@RequestBody Reason form){
        check(s.db.update("UPDATE t_appeal SET ruling=?,judge_id=?,resolved_at=NOW() WHERE id=? AND ruling IS NULL",
            text(form.reason,300),s.uid("ADMIN"),id)==1,"申诉已处理");
        s.audit("申诉裁决","申诉 #"+id,"待裁决","已裁决",form.reason);
    }
}
