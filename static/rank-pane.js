// Historical stock ranks share one scale. The lower 60 points occupy 20% of it.
const RankPane = (() => {
  const blue='#1953c3', orange='#c15707';
  const level=v=>v<=60?v/3:v<=80?20+(v-60)*1.5:50+(v-80)*2.5;

  // Candle timestamps are the first trading day of their period. A developing
  // candle must stop at the replay cut, even if Forward reveals its final bar.
  function sample(rows,bars,last,cut){
    let j=0;
    return bars.map(([day],i)=>{
      const next=bars[i+1]?.[0];
      let pair=null;
      while(j<rows.length && (!next || rows[j][0]<next) && (i!==last || rows[j][0]<=cut)){
        const row=rows[j++];
        if(row[0]>=day)pair=row;
      }
      return pair;
    });
  }

  const crossing=(a,b)=>a==null||b==null?0:a<80&&b>=80?1:a>=80&&b<80?-1:0;
  const cache=new Map();
  function history(tv,start,end){
    const key=[tv,start,end].join('/');
    if(!cache.has(key)){
      if(cache.size>=64)cache.delete(cache.keys().next().value);
      const job=chartRequest('/api/rs-history?'+new URLSearchParams({tv,start,end}))
        .then(r=>{if(!r.ok)throw Error('Ranks unavailable');return r.json();});
      cache.set(key,job);
      job.catch(()=>cache.delete(key));
    }
    return cache.get(key);
  }

  class Readout {
    constructor(){
      this.parts=[];
      this.view={zOrder:()=> 'top',renderer:()=>({draw:target=>target.useMediaCoordinateSpace(p=>this.draw(p))})};
    }
    attached({chart,requestUpdate}){this.chart=chart;this.refresh=requestUpdate;}
    detached(){this.refresh=null;this.chart=null;}
    paneViews(){return [this.view];}
    updateAllViews(){}
    set(parts){this.parts=parts;this.refresh?.();}
    draw({context:ctx,mediaSize:{height}}){
      const small=height<65;
      ctx.save();
      ctx.font='600 '+(small?10:11)+'px Segoe UI, sans-serif';
      ctx.textBaseline='middle';
      const w=this.parts.reduce((sum,[t])=>sum+ctx.measureText(t).width+10,0);
      ctx.fillStyle='rgba(255,255,255,.91)';
      const offset=height<45?44:0;
      ctx.fillRect(offset,0,w+3,small?14:17);
      let x=offset+6;
      for(const [text,color] of this.parts){
        ctx.fillStyle=color||'#475d79';
        ctx.fillText(text,x,small?7:9);
        x+=ctx.measureText(text).width+10;
      }
      ctx.restore();
    }
  }

  class Plot extends Readout {
    constructor(tracker=false){
      super();
      this.tracker=tracker;
      this.points=[];
    }
    async load(symbol,bars,last){
      const ticket=this.ticket=(this.ticket||0)+1;
      this.points=[];
      this.cursor=last;
      if(!bars.length || /^(IDX|BENCH):/.test(symbol.tv)){
        this.set([['RS · stocks only']]);return;
      }
      this.set([['RS 3M / 1M · Loading…']]);
      const end=symbol.forward?.D?.c.at(-1)?.[0] || symbol.last_day;
      // Paint recent history first. Older blocks are shared across symbols on the server.
      let rows=[], until=end;
      const first=bars[0][0];
      try{
        while(until>=first){
          const year=Math.floor(Number(until.slice(0,4))/2)*2;
          const begin=year+'-01-01';
          const chunk=await history(symbol.tv,first>begin?first:begin,until);
          if(this.ticket!==ticket||!this.chart)return;
          rows=chunk.concat(rows);
          until=(year-1)+'-12-31';
          this.more=until>=first;
          this.points=sample(rows,bars,last,symbol.last_day);
          this.hover(this.cursor);
        }
      }catch{
        if(ticket===this.ticket)this.set([['RS history unavailable']]);
      }
    }
    hover(i){
      this.cursor=i;
      if(!this.points?.length)return;
      const p=this.points[i];
      const label=(k,name)=>name+'  '+(p?.[k]??'—')+(p?.[k]>=80?' ●':'');
      this.set([['RS'],[label(1,'3M'),blue],[label(2,'1M'),orange],[p?.[0]||''],[this.more?'Loading…':'']]);
    }
    draw(p){
      const {context:ctx,mediaSize:{width,height}}=p;
      const top=height<65?14:18, h=Math.max(1,height-top-3);
      const y=v=>top+h*(1-level(v)/100);
      ctx.save();
      ctx.fillStyle='#eef2f7';
      ctx.fillRect(0,y(80),width,height-y(80));
      ctx.fillStyle='#e4eaf2';
      ctx.fillRect(0,y(60),width,height-y(60));
      if(this.tracker){
        ctx.setLineDash([6,4]);ctx.strokeStyle='#526780';ctx.lineWidth=1.5;
        for(const v of [90,70]){
          ctx.beginPath();ctx.moveTo(0,y(v));ctx.lineTo(width,y(v));ctx.stroke();
        }
      }
      ctx.setLineDash(this.tracker?[9,3]:[4,3]);ctx.strokeStyle=this.tracker?'#253e5c':'#667c96';ctx.lineWidth=this.tracker?1.75:1;
      ctx.beginPath();ctx.moveTo(0,y(80));ctx.lineTo(width,y(80));ctx.stroke();
      ctx.setLineDash([]);
      const scale=this.chart.timeScale();
      const xs=this.points.map((_,i)=>scale.logicalToCoordinate(i));
      for(const [k,color] of [[1,blue],[2,orange]]){
        ctx.strokeStyle=ctx.fillStyle=color;
        ctx.lineCap='round';
        const stroke=(x1,y1,x2,y2,strong)=>{
          ctx.globalAlpha=strong?1:.69;
          ctx.lineWidth=strong?(k===1?2.25:1.9):(k===1?1.45:1.2);
          ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
          ctx.globalAlpha=1;
        };
        for(let i=1;i<this.points.length;i++){
          const a=this.points[i-1]?.[k], b=this.points[i]?.[k], x0=xs[i-1], x=xs[i];
          if(a==null||b==null||x0==null||x==null)continue;
          const dir=crossing(a,b);
          if(!dir){stroke(x0,y(a),x,y(b),b>=80);continue;}
          const cx=x0+(x-x0)*(y(80)-y(a))/(y(b)-y(a)), cy=y(80);
          stroke(x0,y(a),cx,cy,a>=80);
          stroke(cx,cy,x,y(b),b>=80);
          const size=Math.min(3.5,Math.max(2,(x-x0)*.43));
          ctx.beginPath();ctx.moveTo(cx,cy-dir*size*1.6);
          ctx.lineTo(cx-size,cy+dir*size*.7);ctx.lineTo(cx+size,cy+dir*size*.7);
          ctx.closePath();ctx.fill();
        }
        const v=this.points[this.cursor]?.[k], x=xs[this.cursor];
        if(v!=null && x!=null){
          ctx.beginPath();ctx.arc(x,y(v),2.6,0,2*Math.PI);ctx.fill();
          ctx.strokeStyle='#fff';ctx.lineWidth=.8;ctx.stroke();
        }
      }
      ctx.font='600 10px Segoe UI, sans-serif';
      ctx.textBaseline='middle';
      const labels=h>=60?[100,80,60]:[80];
      if(this.tracker)labels.push(90,70);
      for(const v of labels){
        const guide=v===90||v===70;
        // Stagger tightly spaced labels when several indicators share the chart.
        const x=width-23-(guide && h<80?20:0);
        ctx.fillStyle='rgba(255,255,255,.9)';ctx.fillRect(x,y(v)-6,guide?17:23,12);
        ctx.fillStyle=this.tracker && (guide||v===80)?'#213c59':'#465c77';ctx.fillText(String(v),x+2,y(v));
      }
      ctx.restore();
      super.draw(p);
    }
  }
  return {Readout,Plot,level,sample,crossing,clear:()=>cache.clear()};
})();
if(typeof module!=='undefined')module.exports=RankPane;
