package cn.shishan.recommend;
import java.time.LocalDateTime;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class WindowTest {
    @Test void excludesFutureAndClosedButKeepsLaterFinished(){
        var at=LocalDateTime.of(2026,12,27,12,0);
        var timeline=List.of(
            new Interests.Window("1","old",true,at.minusDays(2),false),
            new Interests.Window("2","ended",true,at.minusDays(1),false),
            new Interests.Window("2","ended",false,at.minusHours(1),false),
            new Interests.Window("3","future",true,at,false),
            new Interests.Window("1","old",false,at.plusDays(1),false),
            new Interests.Window("2","ended",true,at.plusDays(2),false));
        assertEquals(Set.of("1"),Interests.at(timeline,at).keySet());
        assertEquals(Set.of("2","3"),Interests.at(timeline,at.plusDays(3)).keySet());
    }
}
