package cn.shishan.arena;

import java.time.LocalDateTime;
import java.util.*;
import static cn.shishan.arena.Store.check;

/** Preserve manual assignments and the two feeder matches of each bracket slot. */
final class FixturePlanner {
    record Fixture(String id, int round, int slot, String referee, LocalDateTime start) {}
    record Assignment(String id, String referee, LocalDateTime start, boolean fixed) {}
    record Booking(String referee, LocalDateTime start) {}
    private record Position(int round, int slot) {}

    static List<Assignment> plan(LocalDateTime opening, List<Fixture> fixtures,
                                 List<String> referees, Set<Booking> occupied) {
        return plan(opening,fixtures,referees,occupied,false);
    }
    static List<Assignment> plan(LocalDateTime opening,List<Fixture> fixtures,List<String> referees,Set<Booking> occupied,boolean wholeRound){
        return plan(opening,fixtures,referees,new Reservations(1,0,Set.of(),new HashSet<>(occupied)),wholeRound);
    }
    static List<Assignment> plan(LocalDateTime opening,List<Fixture> fixtures,List<String> referees,Reservations slots,boolean wholeRound){
        check(!referees.isEmpty(),"没有可用裁判，请先在账号权限中分配裁判");
        check(!fixtures.isEmpty(),"请先抽签");
        var counts = new HashMap<String,Integer>();
        var ends = new HashMap<Position,LocalDateTime>();
        var result = new ArrayList<Assignment>();
        for (var m : fixtures) {
            if (m.start == null) continue;
            check(referees.contains(m.referee),"原排期的裁判已不可用，请先手动重新分配");
            slots.reserve(m.id,m.referee,m.start);
            counts.merge(m.referee,1,Integer::sum);
        }
        // Earlier rounds first. At the earliest free hour, prefer the least occupied referee.
        var order = Comparator.comparingInt(Fixture::round).thenComparingInt(Fixture::slot);
        for (var m : fixtures.stream().sorted(order).toList()) {
            var earliest = opening;
            if (wholeRound && m.round>1) {
                earliest=ends.entrySet().stream().filter(x->x.getKey().round==m.round-1)
                    .map(Map.Entry::getValue).max(LocalDateTime::compareTo).orElseThrow();
            }else if (m.round > 1) {
                var a = ends.get(new Position(m.round-1,m.slot*2-1));
                var b = ends.get(new Position(m.round-1,m.slot*2));
                check(a!=null && b!=null,"对阵签位不完整，请核对上轮场次");
                earliest = a.isAfter(b) ? a : b;
            }
            var start = m.start;
            var referee = m.referee;
            if (start != null) {
                check(!start.isBefore(earliest),"手动排期早于上轮结束时间，请先调整");
            } else {
                start = earliest;
                while (true) {
                    var hour = start;
                    referee = referees.stream().filter(id -> slots.free(m.id,id,hour))
                            .min(Comparator.comparingInt(id -> counts.getOrDefault(id,0))).orElse(null);
                    if (referee != null) break;
                    start = start.plusHours(1);
                }
                slots.reserve(m.id,referee,start);
                counts.merge(referee,1,Integer::sum);
            }
            ends.put(new Position(m.round,m.slot),start.plusHours(slots.step()));
            result.add(new Assignment(m.id,referee,start,m.start!=null));
        }
        return result;
    }
}
