package cn.shishan.arena;

import java.time.LocalDateTime;
import java.util.*;
import static cn.shishan.arena.FixturePlanner.Booking;
import static cn.shishan.arena.Store.check;

/** Half-open, hour-based reservations. Until a draw is settled any entrant may advance. */
record Reservations(int hours,int rest,Set<String> resources,Set<Booking> busy,
                    Map<String,Set<Long>> participants,Map<LocalDateTime,Set<Long>> holds) {
    Reservations(int hours,int rest,Set<String> resources,Set<Booking> busy){
        this(hours,rest,resources,busy,Map.of(),Map.of());
    }
    // Positive ids denote teams, negative ids denote individual roster members.
    static Set<Long> participants(Map<Long,Set<Long>> pool,Long a,Long b){
        var selected=new HashSet<Long>();
        if(a==null||b==null)pool.values().forEach(selected::addAll);
        for(Long id:new Long[]{a,b})if(id!=null){
            selected.add(id);
            selected.addAll(pool.getOrDefault(id,Set.of()));
        }
        return selected;
    }
    int step(){return hours+rest;}
    static Set<String> resources(String venue,String equipment){
        var result=new HashSet<String>();
        if(venue!=null&&!venue.isBlank())result.add("场地/"+venue.strip().toLowerCase(Locale.ROOT));
        if(equipment!=null)for(String token:equipment.split("[,，]"))
            if(!token.isBlank())result.add("设备/"+token.strip().toLowerCase(Locale.ROOT));
        return result;
    }
    static Reservations load(Store s,long event,long exclude,boolean includeOwn){
        s.one("SELECT id FROM t_planner_lock WHERE id=1 FOR UPDATE");
        var plans=s.rows("SELECT * FROM t_resource_plan WHERE event_id=?",event);
        var own=plans.isEmpty()?new HashMap<String,Object>():plans.getFirst();
        var keys=resources((String)own.get("venue"),(String)own.get("equipment"));
        int hours=(int)own.getOrDefault("hours",1),rest=(int)own.getOrDefault("rest",0);
        var busy=new HashSet<Booking>();
        var entrants=new HashMap<Long,Map<Long,Set<Long>>>();
        s.db.query("""
            SELECT x.event_id,x.team_id,p.user_id FROM t_entry x LEFT JOIN t_entry_player p ON p.entry_id=x.id
            JOIN t_event e ON e.id=x.event_id WHERE x.status='APPROVED' AND (x.event_id=? OR e.status IN ('DRAWN','PUBLISHED'))""",
            (org.springframework.jdbc.core.RowCallbackHandler)r->{
                var set=entrants.computeIfAbsent(r.getLong(1),k->new HashMap<>()).computeIfAbsent(r.getLong(2),k->new HashSet<>());
                set.add(r.getLong(2));
                if(r.getObject(3)!=null)set.add(-r.getLong(3));
            },event);
        var mine=entrants.getOrDefault(event,Map.of());
        var ownMatches=new HashMap<String,Set<Long>>();
        ownMatches.put("",participants(mine,null,null));
        s.db.query("SELECT id,team_a,team_b FROM t_match WHERE event_id=?",
            (org.springframework.jdbc.core.RowCallbackHandler)r->ownMatches.put(r.getString(1),participants(mine,r.getObject(2,Long.class),r.getObject(3,Long.class))),event);
        var holds=new HashMap<LocalDateTime,Set<Long>>();
        s.db.query("""
            SELECT m.event_id,m.referee_id,m.start_at,COALESCE(p.hours,1),p.venue,p.equipment,COALESCE(p.rest,0),m.team_a,m.team_b
            FROM t_match m LEFT JOIN t_resource_plan p ON p.event_id=m.event_id
            WHERE m.id<>? AND (m.event_id<>? OR ?) AND m.start_at IS NOT NULL AND m.referee_id IS NOT NULL""",
            (org.springframework.jdbc.core.RowCallbackHandler)r->{
                var time=r.getObject(3,LocalDateTime.class);
                var same=!Collections.disjoint(keys,resources(r.getString(5),r.getString(6)));
                var others=entrants.get(r.getLong(1));
                var other=others==null||event==r.getLong(1)?Set.<Long>of():participants(others,r.getObject(8,Long.class),r.getObject(9,Long.class));
                var overlap=!Collections.disjoint(ownMatches.get(""),other);
                int gap=overlap?Math.max(rest,r.getInt(7)):0;
                for(int h=-gap;h<r.getInt(4)+gap;h++){
                    var start=time.plusHours(h);
                    if(overlap)holds.computeIfAbsent(start,k->new HashSet<>()).addAll(other);
                    if(same&&h>=0&&h<r.getInt(4))busy.add(new Booking("*",start));
                    if(h>=0&&h<r.getInt(4))busy.add(new Booking(r.getString(2),start));
                }
            },exclude,event,includeOwn);
        return new Reservations(hours,rest,keys,busy,ownMatches,holds);
    }
    boolean free(String referee,LocalDateTime start){return free("",referee,start);}
    // Each key denotes a full hour, even when the booking begins on a half hour.
    // Adjacent intervals may share an endpoint.
    private boolean overlaps(LocalDateTime hour,LocalDateTime start){
        return hour.isBefore(start.plusHours(hours)) && start.isBefore(hour.plusHours(1));
    }
    boolean free(String id,String referee,LocalDateTime start){
        var players=participants.getOrDefault(id,participants.getOrDefault("",Set.of()));
        for(var slot:busy)
            if(("*".equals(slot.referee())||referee.equals(slot.referee()))&&overlaps(slot.start(),start))return false;
        for(var hold:holds.entrySet())
            if(overlaps(hold.getKey(),start)&&!Collections.disjoint(players,hold.getValue()))return false;
        return true;
    }
    void reserve(String id,String referee,LocalDateTime start){
        check(free(id,referee,start),"时段内裁判、参赛队伍、场地或设备已被占用");
        for(int i=0;i<hours;i++)busy.add(new Booking(resources.isEmpty()?referee:"*",start.plusHours(i)));
    }
}
