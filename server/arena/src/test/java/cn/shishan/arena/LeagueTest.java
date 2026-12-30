package cn.shishan.arena;

import org.junit.jupiter.api.Test;
import java.util.*;
import java.util.stream.LongStream;
import static org.junit.jupiter.api.Assertions.*;

class LeagueTest {
    @Test void drawThroughFinal(){
        Random random=new Random(225);
        for(String format:List.of("GROUP","SWISS","DOUBLE","SINGLE"))for(int n:List.of(4,8,16,32))for(int run=0;run<25;run++){
            var seeds=LongStream.rangeClosed(1,n).boxed().toList();
            var stages=League.stages(format,n);
            var done=new ArrayList<League.Result>();var met=new HashSet<Set<Long>>();
            var losses=new HashMap<Long,Integer>();
            int limit=stages.size();
            for(int r=1;r<=limit;r++){
                var matches=League.pair(format,seeds,r,done);
                assertEquals(r>stages.size()?1:stages.get(r-1).size(),matches.size());
                var playing=new HashSet<Long>();int slot=0;
                for(var m:matches){
                    assertTrue(playing.add(m.a())&&playing.add(m.b()));
                    if(format.equals("GROUP")&&r<=3||format.equals("SWISS")&&r<=stages.size()-2)
                        assertTrue(met.add(Set.of(m.a(),m.b())));
                    boolean left=random.nextBoolean();
                    var result=new League.Result(r,++slot,m.a(),m.b(),left?m.a():m.b(),left?1:0,left?0:1);
                    losses.merge(result.loser(),1,Integer::sum);
                    done.add(result);
                    if(format.equals("DOUBLE")&&r==stages.size()&&!left)limit++;
                }
            }
            if(format.equals("DOUBLE"))for(long team:seeds){
                int lost=losses.getOrDefault(team,0);
                if(team==done.getLast().winner())assertTrue(lost<2);else assertEquals(2,lost);
            }
        }
    }
}
