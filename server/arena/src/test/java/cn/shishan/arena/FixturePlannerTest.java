package cn.shishan.arena;

import static org.junit.jupiter.api.Assertions.*;
import static cn.shishan.arena.FixturePlanner.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.*;

class FixturePlannerTest {
    final LocalDateTime start=LocalDateTime.of(2026,12,28,10,0);
    final Fixture first=new Fixture("1",1,1,null,null);
    final Fixture second=new Fixture("2",1,2,null,null);
    final Fixture last=new Fixture("3",2,1,null,null);
    final List<Fixture> bracket=List.of(last,second,first);

    @Test void staggeredIntervalsBlockRefereesVenuesTeamsAndPlayers(){
        var half=start.plusMinutes(30);
        var slots=new Reservations(1,0,Set.of(),new HashSet<>(Set.of(new Booking("2",half))),
            Map.of("a",Set.of(5L,-4L),"b",Set.of(6L),"c",Set.of(7L)),
            Map.of(half,Set.of(-4L,6L)));
        for(var time:List.of(start,start.plusHours(1))){
            assertFalse(slots.free("c","2",time));
            assertFalse(slots.free("a","3",time));
            assertFalse(slots.free("b","3",time));
            assertTrue(slots.free("c","3",time));
        }
        assertTrue(slots.free("a","2",half.minusHours(1)));
        assertTrue(slots.free("a","2",half.plusHours(1)));
        assertFalse(slots.free("c","2",half.plusMinutes(59)));
        var plan=plan(start,List.of(first),List.of("2"),Set.of(new Booking("*",half)));
        assertEquals(start.plusHours(2),plan.getFirst().start());
    }

    @Test void fixedSlotCannotCrossIntoLaterBooking(){
        var slots=new Reservations(2,0,Set.of(),new HashSet<>(Set.of(new Booking("2",start.plusMinutes(90)))));
        assertThrows(ResponseStatusException.class,()->slots.reserve("1","2",start));
        assertTrue(slots.free("1","2",start.minusMinutes(30)));
    }

    @Test void parallelMatchesWithSeparateReferees(){
        var result=plan(start,bracket,List.of("2","3"),Set.of());
        assertEquals(List.of(start,start,start.plusHours(1)),result.stream().map(Assignment::start).toList());
        assertNotEquals(result.get(0).referee(),result.get(1).referee());
    }
    @Test void useWholeIntervalAndRecoverBetweenRounds(){
        var slots=new Reservations(2,1,Set.of("A101"),new HashSet<>(Set.of(new Booking("*",start.plusHours(1)))));
        var result=plan(start,bracket,List.of("2","3"),slots,false);
        assertEquals(List.of(start.plusHours(2),start.plusHours(4),start.plusHours(7)),result.stream().map(Assignment::start).toList());
    }
    @Test void normalizedEquipmentAcrossVenues(){
        var a=Reservations.resources("A101","PC-A， pc-b");
        var b=Reservations.resources("B101","PC-B,PC-C");
        assertFalse(Collections.disjoint(a,b));
        assertTrue(Collections.disjoint(a,Reservations.resources("C101","PC-C")));
    }
    @Test void onlyActualOpponentsBlockTimeUnlessUndecided(){
        var pool=Map.of(1L,Set.of(1L,-9L),2L,Set.of(2L),3L,Set.of(3L),4L,Set.of(4L));
        var slots=new Reservations(1,0,Set.of(),new HashSet<>(),
            Map.of("1",Reservations.participants(pool,1L,2L),"2",Reservations.participants(pool,3L,4L),"3",Reservations.participants(pool,null,null)),
            Map.of(start,Set.of(-9L)));
        assertFalse(slots.free("1","5",start));
        assertTrue(slots.free("2","5",start));
        assertFalse(slots.free("3","5",start));
    }
    @Test void missingRefereeAndImpossibleFinal(){
        assertThrows(ResponseStatusException.class,()->plan(start,bracket,List.of(),Set.of()));
        var earlier=new Fixture("3",2,1,"2",start.plusHours(1));
        assertThrows(ResponseStatusException.class,()->plan(start,List.of(first,second,earlier),List.of("2"),Set.of()));
    }
    @Test void skipBusyHourAndRetainManualBooking(){
        var fixed=new Fixture("1",1,1,"2",start.plusHours(1));
        var result=plan(start,List.of(fixed,second,last),List.of("2"),Set.of(new Booking("2",start)));
        assertTrue(result.getFirst().fixed());
        assertEquals(start.plusHours(1),result.getFirst().start());
        assertEquals(start.plusHours(2),result.get(1).start());
        assertEquals(start.plusHours(3),result.getLast().start());
    }
}
