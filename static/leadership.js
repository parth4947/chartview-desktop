// Competition ranks. A tie shares the rank, including the fifth place cutoff.
const Leadership = (() => {
  const finite = Number.isFinite;
  function ranks(rows, score) {
    const sorted = rows.map(g => [g,score(g)]).filter(pair => finite(pair[1]))
      .sort((a,b) => b[1]-a[1]);
    const result = new Map();
    let rank;
    sorted.forEach(([g,v],i) => {
      if (!i || v !== sorted[i-1][1]) rank=i+1;
      result.set(g,rank);
    });
    return result;
  }

  // A low-coverage comparison can manufacture large jumps. Do not infer
  // movement from a missing observation or a substantially smaller field.
  function classify(rows, now, then) {
    const current=ranks(rows,now), prior=ranks(rows,then);
    const common=rows.filter(g=>current.has(g)&&prior.has(g)).length;
    const comparable=common >= .8*Math.max(current.size,prior.size);
    for(const g of rows){
      g.rank=current.get(g)??null;
      g.was=comparable ? prior.get(g)??null : null;
      g.gain=g.was!=null && g.rank!=null ? g.was-g.rank : null;
      g.entry=g.rank!=null && g.rank<=5 && g.was>5;
    }
  }

  function pockets(groups,base,min,baselineChange) {
    const eligible=g=>g.n>=Math.max(5,min);
    for(const g of groups){
      g.matches=g.hits.length;
      g.rate=g.n?g.matches/g.n:0;
      g.change=g.prior==null || !g.common?null:(g.current-g.prior)/g.common;
      g.leader=g.n>=10 && g.matches>=5 && g.rate>=1.5*base && g.rate-base>=.05-1e-9;
      g.rising=finite(baselineChange) && g.common>=5 && g.current>=3 &&
        g.current-g.prior>=2 && g.change>=.05-1e-9 && g.change-baselineChange>=.03-1e-9 &&
        g.rate>=.8*base-1e-9;
    }
    classify(groups,g=>eligible(g)?g.rate:null,
      g=>eligible(g)&&g.prior!=null&&g.common>=5&&g.common>=.8*g.n?g.prior/g.common:null);
    // A new entry must hold even when restricting today to paired members.
    const paired=ranks(groups,g=>g.was==null?null:g.current/g.common);
    for(const g of groups)g.entry=g.entry && paired.get(g)<=5;
  }

  function markets(groups,benchmark,end,span,ret,lag=5) {
    const score=(g,j)=>ret(g,j-span,j);
    const ref=score(benchmark,end), prev=score(benchmark,end-lag);
    for(const g of groups){
      g.now=score(g,end);
      g.before=score(g,end-lag);
    }
    classify(groups,g=>g.now,g=>g.before);
    for(const g of groups){
      const positive=g.now>0 && finite(ref) && g.now>ref;
      g.leader=positive && g.rank<=5;
      g.rising=positive && g.gain>=3 && finite(prev) && g.now-ref>g.before-prev;
    }
  }
  // Rank each universe independently. A move compares the same measure on
  // two dates, never a short-term rank against a longer-term one.
  function leaders(groups,end,mode='combined'){
    const field=['week','month'].includes(mode)?mode:'combined';
    function snapshot(j){
      const rows=groups.map(({tv,name,values})=>{
        const move=n=>values[j]>0 && values[j-n]>0 ? +(100*(values[j]/values[j-n]-1)).toFixed(6) : null;
        return {tv,name,week:move(5),month:move(21)};
      });
      const week=ranks(rows,r=>r.week),month=ranks(rows,r=>r.month);
      for(const r of rows){
        r.weekRank=week.get(r);
        r.monthRank=month.get(r);
        if(r.weekRank && r.monthRank)r.combined=-(r.weekRank+r.monthRank);
      }
      return rows;
    }
    const rows=snapshot(end), prior=new Map(snapshot(end-5).map(r=>[r.tv,r]));
    classify(rows,r=>r[field],r=>prior.get(r.tv)[field]);
    const eligible=rows.filter(r=>r.rank!=null);
    const direction=mode==='up'?1:mode==='down'?-1:0;
    const list=eligible.filter(r=>!direction || direction*r.gain>0)
      .sort((a,b)=>direction*(b.gain-a.gain)||a.rank-b.rank||a.weekRank-b.weekRank||a.name.localeCompare(b.name));
    return {count:eligible.length,top:list.slice(0,5)};
  }
  return {markets,pockets,ranks,leaders};
})();
if(typeof module!=='undefined')module.exports=Leadership;
