package cn.shishan.arena;

import java.time.ZoneId;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class EventController {
    private final JdbcClient db;
    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");

    public EventController(JdbcClient db) { this.db = db; }

    public record Event(String id, String name, String game, OffsetDateTime startAt,
                        int count, int pending, int capacity, OffsetDateTime deadline, String champion, Long cover, String delayReason, String state) {}

    @GetMapping("/arena/events")
    public List<Event> catalog() {
        return db.sql("""
            SELECT e.id, e.name, e.game_code, e.start_at, e.capacity,e.deadline,e.champion_id,
              (SELECT reason FROM t_operation_log l WHERE l.target=CONCAT('赛事 #',e.id) AND l.action='赛程延期' ORDER BY id DESC LIMIT 1) delay_reason,
              (SELECT revision FROM t_art WHERE kind='event' AND owner_id=e.id) cover,
              (SELECT COUNT(*) FROM t_entry t WHERE t.event_id=e.id AND t.status='APPROVED') AS total,
              (SELECT COUNT(*) FROM t_entry t WHERE t.event_id=e.id AND t.status='PENDING') AS pending,
              CASE
                WHEN e.status='FINISHED' THEN '已结束'
                WHEN EXISTS (SELECT 1 FROM t_match m WHERE m.event_id=e.id AND m.status IN ('LIVE','FINISHED')) THEN '进行中'
                WHEN e.status='OPEN' AND NOW()<e.deadline THEN '报名中'
                WHEN e.status IN ('OPEN','DRAWN') THEN '待排期'
                WHEN e.start_at<NOW() THEN '开赛超时'
                ELSE '待开赛'
              END AS state
            FROM t_event e WHERE e.status <> 'DRAFT'
              AND NOT EXISTS(SELECT 1 FROM t_cancelled_event c WHERE c.event_id=e.id)
            ORDER BY e.status='FINISHED', IF(e.status='FINISHED',e.start_at,NULL) DESC, e.start_at, e.id
            """).query((r,i) -> new Event(r.getString("id"), r.getString("name"), r.getString("game_code"),
                 r.getTimestamp("start_at").toLocalDateTime().atZone(BEIJING).toOffsetDateTime(),
                 r.getInt("total"), r.getInt("pending"), r.getInt("capacity"),r.getTimestamp("deadline").toLocalDateTime().atZone(BEIJING).toOffsetDateTime(),
                 r.getString("champion_id"),r.getObject("cover",Long.class),r.getString("delay_reason"),r.getString("state"))).list();
    }
}
