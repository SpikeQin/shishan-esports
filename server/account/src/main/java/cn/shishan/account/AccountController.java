package cn.shishan.account;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/account")
public class AccountController {
    private final JdbcClient db;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    public AccountController(JdbcClient db) { this.db=db; }

    public record Credentials(String studentNo, String password) {}
    public record Profile(String id, String nickname, String role) {}
    private record User(Profile profile, String hash, int version) {}

    private ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }

    @PostMapping("/login")
    public Profile login(@RequestBody Credentials input, HttpServletRequest request) {
        if(input.password()==null || input.studentNo()==null) throw unauthorized();
        var user=db.sql("""
            SELECT id,nickname,role,password_hash,session_version FROM t_user
            WHERE student_no=? AND enabled=1
            """).param(input.studentNo()).query((r,i) -> new User(
                new Profile(r.getString(1),r.getString(2),r.getString(3)),r.getString(4),r.getInt(5)))
            .optional().orElseThrow(this::unauthorized);
        if(!encoder.matches(input.password(),user.hash())) throw unauthorized();
        var old=request.getSession(false);
        if(old!=null) old.invalidate();
        var session=request.getSession(true);
        session.setAttribute("id",user.profile().id());
        session.setAttribute("version",user.version());
        return user.profile();
    }

    @GetMapping("/me")
    public Profile current(HttpServletRequest request) {
        var session=request.getSession(false);
        if(session==null || session.getAttribute("id")==null) throw unauthorized();
        return db.sql("SELECT id,nickname,role FROM t_user WHERE enabled=1 AND id=? AND session_version=?")
            .params(session.getAttribute("id"),session.getAttribute("version"))
            .query((r,i) -> new Profile(r.getString(1),r.getString(2),r.getString(3)))
            .optional().orElseThrow(this::unauthorized);
    }

    public record Rename(String nickname) {}
    @PutMapping("/me")
    public Profile rename(@RequestBody Rename change,HttpServletRequest request) {
        Profile user=current(request);
        String name=change.nickname()==null?"":change.nickname().strip();
        if(name.isEmpty() || name.length()>24 || name.chars().anyMatch(Character::isISOControl))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"昵称须为 1 至 24 个可见字符");
        db.sql("UPDATE t_user SET nickname=? WHERE id=? AND enabled=1 AND session_version=?")
            .params(name,user.id(),request.getSession(false).getAttribute("version")).update();
        return current(request);
    }

    @PostMapping("/logout")
    public void logout(HttpServletRequest request) {
        var session=request.getSession(false);
        if(session!=null) session.invalidate();
    }

    public record SignUp(String studentNo,String nickname,String password) {}
    @PostMapping("/register")
    public Profile register(@RequestBody SignUp f,HttpServletRequest request) {
        if(f.studentNo()==null || !f.studentNo().matches("[0-9]{6,20}") ||
           f.nickname()==null || f.nickname().isBlank() || f.nickname().length()>24 ||
           f.password()==null || f.password().length()<8 || f.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请输入 6 至 20 位学号、昵称和至少 8 位密码");
        db.sql("INSERT INTO t_user(student_no,nickname,password_hash) VALUES(?,?,?)")
            .params(f.studentNo(),f.nickname().trim(),encoder.encode(f.password())).update();
        return login(new Credentials(f.studentNo(),f.password()),request);
    }

    @GetMapping("/users")
    public java.util.List<java.util.Map<String,Object>> users(HttpServletRequest request) {
        if(!current(request).role().equals("ADMIN"))throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return db.sql("SELECT CAST(id AS CHAR) id,student_no login,nickname,role,enabled FROM t_user WHERE password_hash<>'!' ORDER BY id").query().listOfRows();
    }
    public record Change(String role, boolean enabled) {}
    @org.springframework.transaction.annotation.Transactional
    @PutMapping("/users/{id}")
    public void change(@PathVariable long id,@RequestBody Change body,HttpServletRequest request) {
        Profile admin=current(request);
        if(!admin.role().equals("ADMIN") || admin.id().equals(String.valueOf(id)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"禁止变更自己的管理员权限");
        if(!java.util.Set.of("STUDENT","REF","ADMIN").contains(body.role()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var old=db.sql("SELECT role,enabled FROM t_user WHERE id=? FOR UPDATE").param(id).query((r,i)->r.getString(1)+" / "+r.getInt(2)).optional()
            .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
        if(db.sql("UPDATE t_user SET role=?,enabled=?,session_version=session_version+1 WHERE id=? AND password_hash<>'!'")
          .params(body.role(),body.enabled(),id).update()!=1) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        db.sql("INSERT INTO t_operation_log(actor_id,action,target,before_value,after_value) VALUES(?,?,?,?,?)")
            .params(admin.id(),"调整账号","用户 #"+id,old,body.role()+" / "+(body.enabled()?1:0)).update();
    }
    @PostMapping("/password")
    public void password(@RequestBody java.util.Map<String,String> body,HttpServletRequest request){
        Profile p=current(request);
        String next=body.getOrDefault("next","");
        if(next.length()<8 || next.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"新密码至少 8 位，最多 72 字节");
        var previous=db.sql("SELECT password_hash FROM t_user WHERE id=?").param(p.id()).query(String.class).single();
        if(!encoder.matches(body.getOrDefault("previous",""),previous))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"旧密码不正确");
        db.sql("UPDATE t_user SET password_hash=?,session_version=session_version+1 WHERE id=? AND password_hash=?")
            .params(encoder.encode(next),p.id(),previous).update();
        logout(request);
    }
}
