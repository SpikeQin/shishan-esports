package cn.shishan.recommend;

import java.time.OffsetDateTime;
import java.util.*;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;
import org.springframework.http.client.SimpleClientHttpRequestFactory;

@RestController
public class HotController {
    private final JdbcClient db;
    private final RestClient arena;

    private final HotCache cache;
    public HotController(JdbcClient db,HotCache cache, @Value("${SS_ARENA_URL:http://127.0.0.1:18082}") String url) {
        this.db = db;this.cache=cache;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(1));
        factory.setReadTimeout(Duration.ofSeconds(2));
        this.arena = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    record Candidate(String id, OffsetDateTime startAt, String state) {}

    @GetMapping("/recommend/hot")
    public List<String> hot() {
        return cache.read(this::calculate);
    }
    Map<String,Object> stats(){return cache.stats();}
    void invalidate(){cache.invalidate();}
    private List<String> calculate(){
        var rows = arena.get().uri("/arena/events").retrieve().body(Candidate[].class);
        return rank(Arrays.asList(Objects.requireNonNull(rows)), heat());
    }

    Map<String,Long> heat() {
        Map<String,Long> scores = new HashMap<>();
        db.sql("""
            SELECT event_id, SUM(weight) AS heat FROM (
              SELECT event_id, COUNT(DISTINCT user_id) AS weight FROM t_view_daily
              WHERE view_date BETWEEN CURDATE()-INTERVAL 6 DAY AND CURDATE() GROUP BY event_id
              UNION ALL
              SELECT event_id, 3*COUNT(*) FROM t_favorite WHERE enabled=1 GROUP BY event_id
            ) counts GROUP BY event_id
            """).query((org.springframework.jdbc.core.RowCallbackHandler)
                r -> scores.put(r.getString(1),r.getLong(2)));
        return scores;
    }

    static List<String> rank(List<Candidate> events, Map<String,Long> scores) {
        return events.stream().filter(e -> "报名中".equals(e.state()) || "待开赛".equals(e.state()) || "进行中".equals(e.state()))
            .sorted(Comparator.<Candidate>comparingLong(e -> scores.getOrDefault(e.id(),0L)).reversed()
                .thenComparing(Candidate::startAt).thenComparingLong(e -> Long.parseLong(e.id())))
            .limit(5).map(Candidate::id).toList();
    }
}
