package cn.shishan.arena;

import java.util.*;
import static cn.shishan.arena.Store.check;

/** Multi-stage competitions advance only once the whole preceding round is settled. */
final class League {
    record Pair(long a,long b){}
    record Result(int round,int slot,long a,long b,long winner,int sa,int sb){
        long loser(){return winner==a?b:a;}
    }
    record Stage(String label,int size){}
    static List<Stage> stages(String format,int n){
        int k=Integer.numberOfTrailingZeros(n);
        var stages=new ArrayList<Stage>();
        switch(format){
            case "DOUBLE" -> {
                stages.add(new Stage("胜者组 1",n/2));
                for(int i=2;i<=k;i++){
                    stages.add(new Stage("败者组 "+(2*i-3),n>>i));
                    stages.add(new Stage("胜者组 "+i,n>>i));
                    stages.add(new Stage("败者组 "+(2*i-2),n>>i));
                }
                stages.add(new Stage("决赛",1));
                return stages;
            }
            case "GROUP" -> {
                for(int i=1;i<=3;i++)stages.add(new Stage("小组循环 "+i,n/2));
                n/=2;
            }
            case "SWISS" -> {
                for(int i=1;i<=Math.min(n-1,k+1);i++)stages.add(new Stage("瑞士轮 "+i,n/2));
                n=4;
            }
        }
        for(;n>1;n/=2)stages.add(new Stage(n==2?"决赛":n==4?"半决赛":n+" 强赛",n/2));
        return stages;
    }
    static List<Long> standings(List<Long> seeds,List<Result> results){
        var wins=new HashMap<Long,Integer>();
        var diff=new HashMap<Long,Integer>();
        for(var m:results){
            wins.merge(m.winner,1,Integer::sum);
            diff.merge(m.a,m.sa-m.sb,Integer::sum);
            diff.merge(m.b,m.sb-m.sa,Integer::sum);
        }
        // List.sort is stable: the original draw resolves remaining ties.
        var order=new ArrayList<>(seeds);
        order.sort(Comparator.<Long>comparingInt(id->wins.getOrDefault(id,0)).reversed()
            .thenComparing(Comparator.<Long>comparingInt(id->diff.getOrDefault(id,0)).reversed()));
        return order;
    }
    static List<Pair> adjacent(List<Long> ids){
        var pairs=new ArrayList<Pair>();
        for(int i=0;i<ids.size();i+=2)pairs.add(new Pair(ids.get(i),ids.get(i+1)));
        return pairs;
    }
    static List<Pair> pair(String format,List<Long> seeds,int r,List<Result> done){
        int n=seeds.size();
        var stages=stages(format,n);
        var pairs=new ArrayList<Pair>();
        if(format.equals("GROUP")){
            if(r<=3){
                int[] ix=switch(r){case 1->new int[]{0,1,2,3};case 2->new int[]{0,2,1,3};default->new int[]{0,3,1,2};};
                for(int i=0;i<n;i+=4)for(int j=0;j<4;j+=2)pairs.add(new Pair(seeds.get(i+ix[j]),seeds.get(i+ix[j+1])));
                return pairs;
            }
            if(r==4){
                var order=standings(seeds,done);
                var lists=new ArrayList<List<Long>>();
                for(int i=0;i<n;i+=4)lists.add(order.stream().filter(seeds.subList(i,i+4)::contains).limit(2).toList());
                for(int i=0;i<lists.size();i++)pairs.add(new Pair(lists.get(i).getFirst(),lists.get(lists.size()==1?0:i^1).get(1)));
                return pairs;
            }
        }
        if(format.equals("SWISS")){
            var order=standings(seeds,done);
            if(r<=stages.size()-2){
                var met=new HashMap<Long,Set<Long>>();
                for(var m:done){
                    met.computeIfAbsent(m.a,t->new HashSet<>()).add(m.b);
                    met.computeIfAbsent(m.b,t->new HashSet<>()).add(m.a);
                }
                check(swiss(order,met,pairs),"瑞士轮配对失败");
                return pairs;
            }
            if(r==stages.size()-1)return List.of(new Pair(order.get(0),order.get(3)),new Pair(order.get(1),order.get(2)));
        }
        if(r==1)return adjacent(seeds);
        var prev=done.stream().filter(m->m.round==r-1).toList();
        if(format.equals("DOUBLE")){
            if(r==2)return adjacent(prev.stream().map(Result::loser).toList());
            var earlier=done.stream().filter(m->m.round==r-2).toList();
            if(r==stages.size())return List.of(new Pair(earlier.getFirst().winner,prev.getFirst().winner));
            if(r>stages.size())return List.of(new Pair(prev.getFirst().a,prev.getFirst().b));
            if(r%3==0)return adjacent(done.stream().filter(m->m.round==(r==3?1:r-3)).map(Result::winner).toList());
            if(r%3==1){
                for(int i=0;i<prev.size();i++)pairs.add(new Pair(earlier.get(i).winner,prev.get(prev.size()-1-i).loser()));
                return pairs;
            }
        }
        return adjacent(prev.stream().map(Result::winner).toList());
    }
    static boolean swiss(List<Long> ids,Map<Long,Set<Long>> met,List<Pair> pairs){
        if(ids.isEmpty())return true;
        long a=ids.getFirst();
        for(int i=1;i<ids.size();i++){
            long b=ids.get(i);
            if(met.getOrDefault(a,Set.of()).contains(b))continue;
            var rest=new ArrayList<>(ids);
            rest.remove(i);rest.removeFirst();
            pairs.add(new Pair(a,b));
            if(swiss(rest,met,pairs))return true;
            pairs.removeLast();
        }
        return false;
    }
}
