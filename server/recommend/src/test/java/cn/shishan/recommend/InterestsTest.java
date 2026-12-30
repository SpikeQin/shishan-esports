package cn.shishan.recommend;

import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class InterestsTest {
    @Test void evidenceMatchesRankingAndPopularFill(){
        var model=new Interests.Matrix();
        model.put("1",Map.of("3",0.8,"4",0.2,"8",1d));
        model.put("2",Map.of("3",0.4));
        var picks=Interests.pick(Map.of("1",3d,"2",2d),model,
            Map.of("1","甲","2","乙","3","丙","4","丁","5","戊"),List.of("1","2","3","4","5"));
        assertEquals(List.of("3","4","5"),picks.stream().map(Interests.Pick::id).toList());
        assertEquals(3.2,picks.getFirst().score(),1e-6);
        assertEquals("1",picks.getFirst().evidence().getFirst().id());
        assertEquals(picks.getFirst().score(),picks.getFirst().evidence().stream().mapToDouble(Interests.Evidence::contribution).sum(),1e-6);
        assertEquals("POPULAR",picks.getLast().method());
    }
    @Test void coldStartSkipsFinishedAndReturnsAtMostThree(){
        var picks=Interests.pick(Map.of(),new Interests.Matrix(),Map.of("1","甲","2","乙","3","丙","4","丁"),List.of("5","4","3","2","1"));
        assertEquals(List.of("4","3","2"),picks.stream().map(Interests.Pick::id).toList());
        assertTrue(picks.stream().allMatch(p->p.evidence().isEmpty() && p.method().equals("POPULAR")));
    }
    @Test void positiveNeighborsAndHistoryFilter(){
        var m=new Interests.Matrix();
        m.put("A",Map.of("1",3d,"2",3d));
        m.put("B",Map.of("1",4d,"3",2d));
        var model=Interests.similarities(m);
        assertEquals(0.6,model.get("1").get("2"),1e-6);
        assertEquals(0.8,model.get("1").get("3"),1e-6);
        assertFalse(model.get("1").containsKey("1"));
        assertEquals(List.of("3","2","4"),Interests.pick(Map.of("1",3d),model,Map.of("1","甲","2","乙","3","丙","4","丁"),List.of("1","2","4")).stream().map(Interests.Pick::id).toList());
    }
}
