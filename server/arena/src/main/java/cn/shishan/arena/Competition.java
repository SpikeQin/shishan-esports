package cn.shishan.arena;

import org.springframework.stereotype.Component;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ApplicationArguments;
import java.util.*;
import java.time.LocalDateTime;
import static cn.shishan.arena.Store.*;

@Component
class Competition implements ApplicationRunner {
    final Store s;
    Competition(Store s){this.s=s;}
    public void run(ApplicationArguments args){
        index("t_game","game_aggregate","match_id,winner_id,recorded_at");
        index("t_entry_player","player_entries","user_id,entry_id");
        index("t_match","match_status_date","status,start_at,event_id");
        index("t_match","match_schedule","start_at,referee_id,event_id");
        index("t_operation_log","event_actions","target,action,id");
        var clause=s.db.queryForObject("""
          SELECT check_clause FROM information_schema.check_constraints
          WHERE constraint_schema=DATABASE() AND constraint_name='event_size'""",String.class);
        if(!clause.contains("16"))s.db.execute("""
           ALTER TABLE t_event DROP CHECK event_size, ADD CONSTRAINT event_size
           CHECK(capacity IN (4,8,16,32) OR (status='FINISHED' AND capacity=19))""");
    }
    private void index(String table,String name,String columns){
        if(s.count("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=?",table,name)==0)
            s.db.execute("CREATE INDEX "+name+" ON "+table+"("+columns+")");
    }
    static final String OPTIONS="""
        COALESCE(o.format,'SINGLE') format,COALESCE(o.best_of,3) best_of,
        o.rules,o.prizes,o.bulletin
        """;
    static String format(Map<String,Object> event){return event.getOrDefault("format","SINGLE").toString();}
    static boolean multi(Map<String,Object> event){return !"SINGLE".equals(format(event));}
    static int required(Map<String,Object> event){return num(event,"best_of")/2+1;}
    void draw(long id,Map<String,Object> event,List<Long> teams){
        String format=format(event);
        var stages=League.stages(format,teams.size());
        var pairs=League.pair(format,teams,1,List.of());
        s.db.update("UPDATE t_event_options SET seeds=? WHERE event_id=?",teams.toString(),id);
        for(int i=0;i<stages.size();i++)for(int j=0;j<stages.get(i).size();j++){
            s.db.update("INSERT INTO t_match(event_id,round_no,slot_no,team_a,team_b) VALUES(?,?,?,?,?)",
               id,i+1,j+1,i==0?pairs.get(j).a():null,i==0?pairs.get(j).b():null);
        }
    }
    private List<League.Result> results(long id,int round){
        return s.db.query("""
            SELECT m.round_no,m.slot_no,m.team_a,m.team_b,m.winner_id,
            (SELECT COUNT(*) FROM t_game WHERE match_id=m.id AND winner_id=m.team_a),
            (SELECT COUNT(*) FROM t_game WHERE match_id=m.id AND winner_id=m.team_b)
            FROM t_match m WHERE event_id=? AND round_no<=? ORDER BY round_no,slot_no""",
            (rs,i)->new League.Result(rs.getInt(1),rs.getInt(2),rs.getLong(3),rs.getLong(4),rs.getLong(5),rs.getInt(6),rs.getInt(7)),id,round);
    }
    private List<Long> seeds(long id){
        return s.db.queryForList("""
            SELECT t.team FROM t_event_options o,JSON_TABLE(o.seeds,'$[*]' COLUMNS(seq FOR ORDINALITY,team BIGINT PATH '$')) t
            WHERE event_id=? ORDER BY t.seq""",Long.class,id);
    }
    List<League.Pair> projected(long id,Map<String,Object> event,int round,int slot,String winner,int sa,int sb){
        if(winner==null||s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND round_no=? AND slot_no<>? AND status<>'FINISHED'",id,round,slot)>0)return List.of();
        var done=results(id,round).stream().map(m->m.round()==round&&m.slot()==slot?
            new League.Result(round,slot,m.a(),m.b(),Long.parseLong(winner),sa,sb):m).toList();
        return League.pair(format(event),seeds(id),round+1,done);
    }
    List<Long> advance(long id,Map<String,Object> event,int round){
        if(s.count("SELECT COUNT(*) FROM t_match WHERE event_id=? AND round_no=? AND status<>'FINISHED'",id,round)>0)return List.of();
        String format=format(event);
        var results=results(id,round);
        var seeds=seeds(id);
        var last=results.getLast();
        int finalRound=League.stages(format,seeds.size()).size();
        if(round==finalRound&&format.equals("DOUBLE")&&last.winner()==last.b()){
            var m=s.one("SELECT referee_id,start_at FROM t_match WHERE event_id=? AND round_no=?",id,round);
            var slots=Reservations.load(s,id,0,true);
            var start=java.time.OffsetDateTime.parse((String)m.get("start_at")).toLocalDateTime().plusHours(slots.step());
            while(!slots.free((String)m.get("referee_id"),start))start=start.plusHours(1);
            s.db.update("INSERT INTO t_match(event_id,round_no,slot_no,referee_id,start_at) VALUES(?,?,1,?,?)",id,round+1,m.get("referee_id"),start);
        }else if(round>=finalRound){
            s.db.update("UPDATE t_event SET status='FINISHED',champion_id=? WHERE id=?",last.winner(),id);
            s.visibility(id,false);
            return List.of();
        }
        var pairs=League.pair(format,seeds,round+1,results);
        for(int i=0;i<pairs.size();i++){
            check(s.db.update("""
               UPDATE t_match SET team_a=?,team_b=?,status='READY',version=version+1
               WHERE event_id=? AND round_no=? AND slot_no=? AND status='WAITING'""",
               pairs.get(i).a(),pairs.get(i).b(),id,round+1,i+1)==1,"下一轮签位已变化");
        }
        return s.db.queryForList("SELECT id FROM t_match WHERE event_id=? AND round_no=?",Long.class,id,round+1);
    }
}
