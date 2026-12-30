package cn.shishan.recommend;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import cn.shishan.recommend.HotController.Candidate;

class HotTest {
    @Test void excludesUnscheduledAndOverdueEventsBeforeTakingTopFive() {
        var t=OffsetDateTime.parse("2026-12-30T14:00:00+08:00");
        var events=List.of(new Candidate("1",t,"待排期"),new Candidate("2",t,"开赛超时"),
            new Candidate("3",t,"已结束"),new Candidate("4",t,"报名中"),new Candidate("5",t,"进行中"),
            new Candidate("6",t,"待开赛"),new Candidate("7",t,"报名中"),new Candidate("8",t,"进行中"));
        assertEquals(List.of("6","4","5","7","8"),HotController.rank(events,Map.of("1",100L,"2",90L,"3",80L,"6",20L)));
        assertEquals(List.of(),HotController.rank(events.subList(0,3),Map.of()));
    }

    @Test void excludesFinishedThenBreaksTiesByTimeAndNumericId() {
        var t=OffsetDateTime.parse("2026-12-28T12:00:00+08:00");
        var events=List.of(new Candidate("11",t,"报名中"), new Candidate("3",t,"待开赛"),
            new Candidate("6",t.minusDays(1),"进行中"), new Candidate("5",t,"已结束"),
            new Candidate("7",t,"报名中"),new Candidate("8",t,"待开赛"),new Candidate("16",t,"报名中"));
        assertEquals(List.of("11","6","3","7","8"),HotController.rank(events,Map.of("5",100L,"11",5L)));
    }
}
