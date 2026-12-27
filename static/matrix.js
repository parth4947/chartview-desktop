/* Markets matrix. The surrounding Markets view owns dates and category-wide ranks. */
const MarketMatrix = (() => {
  'use strict';
  const sorts={strong:'Strongest',leader:'Leaders first',rising:'Emerging first',entry:'New top 5 first',gain:'Most ranks gained',weak:'Weakest'};
  const compare=mode=>(a,b)=>{
    if(a.rank==null||b.rank==null)return (a.rank==null)-(b.rank==null);
    if(mode==='weak')return b.rank-a.rank;
    if(mode==='gain' || mode==='rising' && a.rising && b.rising){
      if(a.gain==null||b.gain==null)return (a.gain==null)-(b.gain==null)||a.rank-b.rank;
      return b.gain-a.gain||a.rank-b.rank;
    }
    if(['leader','entry','rising'].includes(mode) && a[mode]!==b[mode])return a[mode]?-1:1;
    return a.rank-b.rank;
  };
  const ticker=tv=>tv.split(':').pop();
  function constituents(symbols,prices,relative,bench){
    return symbols.map(tv=>{
      const [start,end]=prices[tv]||[];
      const ret=start>0 && end>0?(end/start-1)*100:null;
      const value=!relative?ret:ret==null||bench==null?null:ret-bench;
      return {tv,name:ticker(tv),ret,value,local:!!prices[tv]};
    }).sort((a,b)=>(a.ret==null)-(b.ret==null)||b.ret-a.ret||a.name.localeCompare(b.name));
  }
  // Fill both rows in descending return order. Reserve the last slot for expansion.
  function sample(rows,limit){
    const valid=rows.filter(r=>r.ret!=null);
    if(rows.length<=limit && rows.length===valid.length)return rows;
    return [...valid.slice(0,limit-1),null];
  }
  // RRG labels W-SUN bars with their first session. A preview needs the
  // inclusive end of that same bar, even after holidays or during a partial week.
  function rotationEnd(start,tf,asof){
    if(tf!=='W')return start;
    const day=new Date(start+'T00:00:00Z');
    day.setUTCDate(day.getUTCDate()+(7-day.getUTCDay())%7);
    const sunday=day.toISOString().slice(0,10);
    return asof && asof<sunday?asof:sunday;
  }
  const scale=n=>Math.round(3*Math.sqrt(n));
  const palette=['#ac284b','#d24561','#f0929f','#f8c7cf','#fce4e8','#edf1f6',
    '#dcf5eb','#a9e7d1','#62cfab','#128468','#04634f'];
  function color(v,n){
    if(v==null)return 'class="mx-na"';
    const i=Math.min(5,Math.ceil(Math.abs(v)/scale(n)*5))*Math.sign(v);
    return 'style="background:'+palette[i+5]+';color:'+(Math.abs(i)>=4?'white':i<0?'#651c34':i>0?'#064437':'#40516a')+'"';
  }
  const number=v=>v==null?'—':Math.abs(v)<.005?'0.0':(v>0?'+':'')+v.toFixed(Math.abs(v)<.05?2:1);
  const periods={D:'daily',W:'weekly',M:'monthly'};
  const strokes={ema10:'#172336',ema20:'#2962ff',avwap:'#cf2841'};
  function linePath(values,x,y){
    let pen='M',path='';
    values.forEach((v,i)=>{
      if(!Number.isFinite(v)){pen='M';return;}
      path+=pen+x(i).toFixed(2)+' '+y(v).toFixed(2);
      pen='L';
    });
    return path;
  }
  function sparkline(values,avwap=null,stretch=false){
    const valid=values?.filter(Number.isFinite)||[];
    if(valid.length<2)return 'No history';
    const prices=valid.concat(avwap?.filter(Number.isFinite)||[]);
    const low=Math.min(...prices), range=Math.max(...prices)-low;
    const x=i=>114-110*(values.length-1-i)/(stretch?values.length-1:59);
    const y=v=>range?32-28*(v-low)/range:18;
    const path=linePath(values,x,y);
    const ref=avwap?linePath(avwap,x,y):'';
    return '<svg viewBox="0 0 118 36" preserveAspectRatio="none" aria-hidden="true">'+
      '<path d="'+path+'" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" vector-effect="non-scaling-stroke" fill="none"/>'+
      (ref?'<path d="'+ref+'" stroke="'+strokes.avwap+'" stroke-width="1.55" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" fill="none"/>':'')+
      '<circle cx="114" cy="'+y(valid.at(-1))+'" r="1.8" fill="currentColor"/></svg>';
  }

  // Share exact, date-cut previews across hover, setup results and Strength.
  const previews=new Map();
  const avwapKey='chartview.miniAvwap';
  let miniAvwap=true,closeTracePreview=()=>{};
  try{miniAvwap=localStorage.getItem(avwapKey)!=='off';}catch{}
  const traces=new WeakMap();
  function drawTrace(el){
    const series=traces.get(el);
    if(series)el.innerHTML=sparkline(series.closes,miniAvwap?series.av:null,true);
  }
  function syncSwitches(){
    for(const b of document.querySelectorAll('[data-mini-avwap]')){
      b.setAttribute('aria-pressed',String(miniAvwap));
    }
  }
  function readPreview(tv,tf,end){
    const key=[tv,tf,end].join('|');
    if(previews.has(key))return previews.get(key);
    const job=fetch('/api/preview?'+new URLSearchParams({tv,tf,end})).then(res=>{
      if(!res.ok)throw Error('Preview unavailable');
      return res.json();
    }).catch(err=>{if(previews.get(key)===job)previews.delete(key);throw err;});
    if(previews.size>=320)previews.delete(previews.keys().next().value);
    previews.set(key,job);
    return job;
  }
  function chartStrip(){
    let observer,region,version=0;
    function clear(){
      if(region)closeTracePreview(region);
      region=null;
      observer?.disconnect();
      version++;
    }
    function show(root,tf,end,withAvwap=true){
      clear();
      if(!root||!tf||!end)return;
      region=root;
      syncSwitches();
      const current=version,queue=new Set();
      let running=0;
      async function load(el){
        const tv=el.dataset.trace;
        try{
          const data=await readPreview(tv,tf,el.dataset.end);
          if(version!==current||!el.isConnected)return;
          const matches=el.dataset.periodStart?data?.bars?.at(-1)?.[0]===el.dataset.periodStart:data?.last===end;
          if(!data?.bars?.length||!matches){
            el.textContent=data?.last?'Last '+data.last:'No history';
            return;
          }
          const closes=data.bars.slice(-60).map(b=>b[4]);
          const av=withAvwap?data.lines?.avwap?.slice(-60):null;
          traces.set(el,{closes,av});
          drawTrace(el);
          const delta=el.parentElement.querySelector('[data-distance]');
          if(delta && av?.at(-1)>0){
            const gap=(closes.at(-1)/av.at(-1)-1)*100;
            delta.textContent=number(gap)+'%';delta.className=gap>=0?'up':'dn';
          }
        }catch{if(current===version)el.textContent='Unavailable';}
      }
      function drain(){
        while(current===version && running<3 && queue.size){
          const el=queue.values().next().value;
          queue.delete(el);running++;
          load(el).finally(()=>{running--;drain();});
          observer.unobserve(el);
        }
      }
      observer=new IntersectionObserver(entries=>{
        if(version!==current)return;
        for(const entry of entries){
          if(entry.isIntersecting)queue.add(entry.target);
          else queue.delete(entry.target);
        }
        drain();
      },{root,rootMargin:'90px 0px'});
      for(const el of root.querySelectorAll('[data-trace]')){
        el.dataset.tf=tf;
        el.dataset.end=el.dataset.periodStart?rotationEnd(el.dataset.periodStart,tf,end):end;
        traces.delete(el);
        if(previews.has([el.dataset.trace,tf,el.dataset.end].join('|')))load(el);
        else {
          if(!el.dataset.periodStart)el.textContent='…';
          observer.observe(el);
        }
      }
    }
    return {show,clear};
  }
  function create({adrFilter,root,$,esc,fmt,signed,hue,shortName,badge,draw,save,stop,charts,period,info,stockQuery,tradingView,stockLabel,stockMenu,stockMark}){
    const expanded=new Set(),windows=new Map(),groupCharts=chartStrip();
    let cfg, groups=[], visible=[], members, bench, start, end, family, revision=0, wait, restore=0;
    let target, timer, loading=false, previewId=0;
    const miniCache=new Map();
    let miniObserver,miniEpoch=0;
    function cancelMinis(stockOnly=false){
      if(!stockOnly)groupCharts.clear();
      miniObserver?.disconnect();
      miniEpoch++;
    }
    const miniKey=(day,tf,tv,avwap)=>[day,tf,tv,avwap].join('|');
    async function fetchMinis(symbols,tf,day,avwap){
      const res=await fetch('/api/matrix/lines',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({symbols,tf,end:day,avwap})});
      if(!res.ok)throw Error('Mini charts unavailable');
      const data=await res.json();
      for(const tv of symbols){
        const line=data[tv];
        if(miniCache.size>=1800)miniCache.delete(miniCache.keys().next().value);
        miniCache.set(miniKey(day,tf,tv,avwap),sparkline(line?.closes??line,line?.avwap));
      }
    }
    // Keep the current matrix intact while preparing the next visible rows.
    // Use the same rank order as paint, including rows that just moved up.
    async function warmVisible(viz){
      const rows=[...viz.querySelectorAll('.mx-row')];
      const top=viz.getBoundingClientRect().top, bottom=top+viz.clientHeight;
      const first=rows.findIndex(row=>row.getBoundingClientRect().bottom>top);
      if(first<0)return;
      const count=rows.slice(first).findIndex(row=>row.getBoundingClientRect().top>=bottom);
      const symbols=new Set(), jobs=[], day=end, tf=cfg.preview;
      const q=cfg.q.trim().toLowerCase();
      let index=0;
      for(const group of groups){
        let names=members.members[group.tv]||[];
        const filtered=q && !(group.name+' '+(group.link||'')).toLowerCase().includes(q);
        if(filtered){
          names=names.filter(tv=>ticker(tv).toLowerCase().includes(q));
          if(!names.length)continue;
        }
        if(index++<first)continue;
        jobs.push(readPreview(group.tv,tf,day));
        const sorted=constituents(names,members.prices,cfg.rank==='relative',bench);
        const tiles=filtered||expanded.has(group.tv)?sorted:sample(sorted,2*cols);
        for(const row of tiles){
          if(row?.local && !miniCache.has(miniKey(day,tf,row.tv,miniAvwap)))symbols.add(row.tv);
          if(symbols.size>=128)break;
        }
        if(index>=first+(count<0?rows.length-first:count) || symbols.size>=128)break;
      }
      const missing=[...symbols];
      while(missing.length)jobs.push(fetchMinis(missing.splice(0,64),tf,day,miniAvwap));
      await Promise.allSettled(jobs);
    }
    // Load the visible rows first, with one extra screenful for smooth scrolling.
    function loadMinis(stockOnly=false){
      cancelMinis(stockOnly);
      if(!cfg.minis)return;
      const viz=$('market-viz'),epoch=miniEpoch,tf=cfg.preview,day=end;
      if(!stockOnly)groupCharts.show(viz,tf,day,false);
      const avwap=miniAvwap;
      const queue=new Map(),key=tv=>miniKey(day,tf,tv,avwap);
      let busy=false;
      async function drain(){
        if(busy||!queue.size||epoch!==miniEpoch)return;
        busy=true;
        const symbols=[...queue.keys()].slice(0,64);
        try{await fetchMinis(symbols,tf,day,avwap);}catch{/* Retry when the view changes. */}
        if(epoch!==miniEpoch)return;
        for(const tv of symbols){
          const html=miniCache.get(key(tv))||'Unavailable';
          for(const el of queue.get(tv)||[])el.innerHTML=html;
          queue.delete(tv);
        }
        busy=false;
        drain();
      }
      miniObserver=new IntersectionObserver(entries=>{
        if(epoch!==miniEpoch)return;
        for(const {target:el,isIntersecting} of entries){
          const tv=el.parentElement.dataset.instrument;
          if(!isIntersecting){
            queue.get(tv)?.delete(el);
            if(!queue.get(tv)?.size)queue.delete(tv);
            continue;
          }
          if(miniCache.has(key(tv)))el.innerHTML=miniCache.get(key(tv));
          else{
            if(!queue.has(tv))queue.set(tv,new Set());
            queue.get(tv).add(el);
          }
        }
        drain();
      },{root:viz,rootMargin:'200px 0px'});
      for(const el of viz.querySelectorAll('button .mx-spark')){
        const tv=el.parentElement.dataset.instrument;
        el.innerHTML=miniCache.get(key(tv))||'…';
        if(!miniCache.has(key(tv)))miniObserver.observe(el);
      }
    }
    const popup=document.createElement('div');
    popup.id='mx-preview';
    popup.hidden=true;
    document.body.append(popup);
    closeTracePreview=region=>{if(target && (!target.isConnected||region.contains(target)))dismiss();};
    document.addEventListener('click',e=>{
      if(!e.target.closest('[data-mini-avwap]'))return;
      miniAvwap=!miniAvwap;
      try{localStorage.setItem(avwapKey,miniAvwap?'on':'off');}catch{}
      syncSwitches();
      for(const el of document.querySelectorAll('[data-trace]'))drawTrace(el);
      if(active() && cfg.minis && !loading && $('mx-context'))loadMinis(true);
    });
    const active=()=>root.classList.contains('active') && root.classList.contains('matrix-mode');
    const unit=()=>cfg.rank==='relative'?' pp':'%';
    function dismiss(){
      previewId++;
      clearTimeout(timer);
      popup.hidden=true;
      target=null;
    }
    function hide(){
      dismiss();
      cancelMinis();
      clearTimeout(wait);
      const viz=$('market-viz');
      if(viz && loading){
        viz.inert=false;
        viz.classList.remove('mx-loading');
      }
      loading=false;
      revision++;
      observer.disconnect();
    }
    function reset(){
      hide();
      windows.clear();
      miniCache.clear();
    }
    function toolbar(reference){
      const limit=scale(cfg.span);
      $('perf-stats').innerHTML='<label>Sort <select id="mx-sort">'+Object.entries(sorts).map(([id,label])=>
        '<option value="'+id+'" '+(cfg.matrixSort===id?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
        '<span>'+esc(reference)+' <b class="'+hue(bench)+'">'+signed(bench)+'</b></span>'+
        '<span class="mx-key">−'+limit+unit()+' <i>'+palette.map(c=>'<i style="background:'+c+'"></i>').join('')+'</i> +'+limit+unit()+'</span>'+
        '<span class="lab-spacer"></span><span class="mx-hint" title="Right-click for peers, flags or lists">Ticker ↗ TradingView · Tile opens Charts</span>'+
        '<div class="seg"><button data-minis="0" class="'+(!cfg.minis?'on':'')+'">Tiles</button>'+
        '<button data-minis="1" class="'+(cfg.minis?'on':'')+'">Mini charts</button></div>'+
        (cfg.minis?'<button class="trace-key" data-mini-avwap title="Toggle AVWAP on stock mini charts">AVWAP</button>':'')+
        '<div class="mx-tf" title="Press D, W or M to switch the chart timeframe">Charts <div class="seg">'+['D','W','M'].map((tf,i)=>
          '<button data-preview="'+tf+'" title="'+['Daily','Weekly','Monthly'][i]+'" class="'+(cfg.preview===tf?'on':'')+'">'+tf+'</button>').join('')+
        '</div></div><button class="lead-help" id="market-rules">Rank guide</button>';
      syncSwitches();
      $('mx-sort').onchange=e=>{cfg.matrixSort=e.target.value;stop();$('market-viz').scrollTop=0;draw();};
    }
    function render(config,sorted,reference,benchmark,from,to){
      const switching=cfg?.minis && end && end!==to && family===config.group;
      hide();
      cfg=config;groups=sorted;bench=benchmark;start=from;end=to;
      if(family!==cfg.group){
        family=cfg.group;expanded.clear();restore=0;
      }
      const viz=$('market-viz'), ticket=revision;
      toolbar(reference);
      const key=[family,start,end,adrFilter.key].join('|');
      if(windows.has(key) && !switching){
        members=windows.get(key);
        paint();
        return;
      }
      visible=[];
      $('perf-charts').disabled=true;
      loading=true;
      if(!viz.querySelector('.mx-row'))viz.innerHTML='<div class="lab-empty" role="status">Reading constituent returns…</div>';
      viz.inert=true;
      viz.classList.add('mx-loading');
      wait=setTimeout(async()=>{
        try{
          let payload=windows.get(key);
          if(!payload){
            const res=await chartRequest('/api/matrix?'+new URLSearchParams({group:family,start,end,...adrFilter.params}));
            if(!res.ok)throw Error(res.status===404?'Restart the local Chartview server to enable Matrix.':'Could not read the matrix.');
            payload=await res.json();
            if(ticket!==revision)return;
            if(windows.size>=8)windows.delete(windows.keys().next().value);
            windows.set(key,payload);
          }
          members=payload;
          if(switching)await warmVisible(viz);
          if(ticket!==revision)return;
          paint();
        }catch(err){
          if(ticket===revision){
            stop();
            viz.innerHTML='<div class="lab-empty">'+esc(err.message)+' <button class="btn" id="mx-retry">Retry</button></div>';
          }
        }finally{
          if(ticket===revision){
            loading=false;
            viz.inert=false;
            viz.classList.remove('mx-loading');
          }
        }
      },45);
    }
    const observer=new ResizeObserver(()=>{
      if(active() && !loading && columns()!==cols){dismiss();paint();}
    });
    let cols=0;
    function columns(){
      const width=$('mx-stock-title')?.getBoundingClientRect().width||0;
      return Math.max(3,Math.floor((width-12)/115));
    }
    function paint(){
      const viz=$('market-viz'), q=cfg.q.trim().toLowerCase(), relative=cfg.rank==='relative';
      cancelMinis();
      viz.classList.toggle('mx-minis',!!cfg.minis);
      const spans=[...new Set([1,5,21,63,cfg.span])].sort((a,b)=>a-b);
      visible=[];
      const matches=new Map();
      const exactGroup=q && groups.some(g=>g.name.toLowerCase()===q);
      const exactStock=!exactGroup && stockQuery(q);
      for(const g of groups){
        if(exactGroup && g.name.toLowerCase()!==q)continue;
        const syms=members.members[g.tv]||[];
        if(exactStock){
          if(!syms.includes(exactStock))continue;
          matches.set(g.tv,new Set([exactStock]));
        }else if(q && !(g.name+' '+(g.link||'')).toLowerCase().includes(q)){
          const hits=syms.filter(s=>ticker(s).toLowerCase().includes(q));
          if(!hits.length)continue;
          matches.set(g.tv,new Set(hits));
        }
        visible.push(g);
      }
      $('perf-charts').disabled=!visible.length;
      if(!visible.length){
        viz.innerHTML='<div class="lab-empty">No matching groups. Try another category, clear search or turn off Pinned.</div>';
        return;
      }
      viz.style.setProperty('--horizons',spans.length);
      const scroll=viz.scrollTop;
      viz.innerHTML='<div class="mx-line mx-head"><span>Group · Rank vs '+cfg.rankLag+' sessions ago</span>'+
        spans.map(n=>'<button data-window="'+n+'" class="'+(n===cfg.span?'chosen':'')+'" title="Rank groups and color stocks by '+n+' sessions">'+period(n)+'</button>').join('')+
        '<span title="Members with positive returns / members with both closes">Up / priced</span>'+
        '<span id="mx-stock-title">'+period(cfg.span)+' return ('+unit().trim()+') · <b id="mx-context">'+
        (cfg.minis?'60 '+periods[cfg.preview]+' closes':'Strongest to weakest')+'</b> <span>+N shows all</span></span></div>';
      cols=columns();
      viz.style.setProperty('--tiles',cols);
      viz.insertAdjacentHTML('beforeend',visible.map(g=>{
        const rows=constituents(members.members[g.tv]||[],members.prices,relative,bench);
        const priced=rows.filter(r=>r.ret!=null).length, up=rows.filter(r=>r.ret>0).length, down=rows.filter(r=>r.ret<0).length;
        const match=matches.get(g.tv), filtered=match?rows.filter(r=>match.has(r.tv)):rows;
        const open=expanded.has(g.tv), limit=2*cols;
        const tiles=open||match?filtered:sample(filtered,limit);
        const hidden=filtered.length-tiles.length+1;
        const movement=g.gain==null?'':g.gain>0?'↑'+g.gain:g.gain<0?'↓'+(-g.gain):'→';
        const id=esc(g.tv), rank=g.rank==null?'—':'#'+g.rank;
        return '<div class="mx-line mx-row" data-group="'+id+'">'+
          '<div class="mx-group"><button data-instrument="'+id+'" aria-label="'+esc(g.name)+'">'+esc(g.name.replace(/^Nifty /,'').replace(/ Index$/,''))+
          (cfg.minis?'<i class="cv-trace" data-trace="'+id+'"></i>':'')+'</button>'+
          '<div><strong>'+rank+'</strong> <b class="'+hue(g.gain)+'">'+movement+'</b> '+badge(g)+'</div></div>'+
          spans.map(n=>{
            const v=cfg.span===n?g.period:g['s'+n];
            return '<button data-window="'+n+'" class="mx-return '+(n===cfg.span?'chosen':'')+'" title="'+period(n)+' '+signed(v,unit())+'"><span '+color(v,n)+'>'+number(v)+'</span></button>';
          }).join('')+
          '<div class="mx-breadth" title="'+up+' up · '+down+' down · '+(priced-up-down)+' flat · '+(rows.length-priced)+' unpriced of '+rows.length+' current members">'+
          '<span>'+(priced?up+' / '+priced:'—')+'</span><i><i style="width:'+100*up/(priced||1)+'%"></i><i style="width:'+100*down/(priced||1)+'%"></i></i>'+
          (priced<rows.length?'<small>of '+rows.length+'</small>':'')+'</div>'+
          '<div class="mx-tiles">'+
          (open && !match && (filtered.length>limit || priced<rows.length)?'<button class="mx-more" data-expand>Show less</button>':'')+
          tiles.map(r=>r?tile(r):'<button class="mx-more" data-expand aria-label="Show all '+filtered.length+' members">+'+hidden+(priced===0?' unpriced':'')+'</button>').join('')+
          (match?'<small>'+filtered.length+(filtered.length===1?' match':' matches')+'</small>':'')+(!rows.length?'<small>'+(adrFilter.active?'No matches':'No constituents')+'</small>':'')+'</div></div>';
      }).join(''));
      viz.scrollTop=restore||scroll;
      restore=0;
      viz.onscroll=dismiss;
      observer.observe(viz);
      loadMinis();
    }
    function tile(r){
      const label=esc(r.name)+' '+signed(r.value,unit());
      const body='<span '+color(r.value,cfg.span)+'><b>'+tradingView.link(r.tv,r.name,cfg.preview,'c',true)+'</b><span>'+number(r.value)+'</span></span>'+
        (cfg.minis?'<i class="mx-spark">'+(r.local?'…':'No local chart')+'</i>':'');
      return r.local?'<div class="mx-stock"><button class="mx-tile" data-instrument="'+esc(r.tv)+'" aria-label="'+label+'">'+body+'</button>'+
        '<button class="mx-save" aria-label="Flag or watchlist '+esc(r.name)+'" title="Flag, watchlist or Journal">'+stockMark(r.tv)+'</button></div>':
        '<span class="mx-tile" title="'+esc(r.tv)+' · No local chart">'+body+'</span>';
    }
    function timeframe(tf){
      cfg.preview=tf;
      tradingView.refresh($('market-viz'),tf,'c');
      root.querySelectorAll('[data-preview]').forEach(b=>b.classList.toggle('on',b.dataset.preview===tf));
      save();
      if(cfg.minis && !loading && $('mx-context')){
        $('mx-context').textContent='60 '+periods[tf]+' closes';
        loadMinis();
      }
      if(target)preview(target);
    }
    function saveStock(e,el){
      e.preventDefault();
      e.stopPropagation();
      dismiss();stop();
      const tile=el.closest('.mx-stock').querySelector('.mx-tile');
      stockMenu(tile, tile.dataset.instrument,end);
    }
    root.addEventListener('contextmenu',e=>{
      const el=e.target.closest('.mx-stock');
      if(active() && el)saveStock(e,el);
    });
    root.addEventListener('click',e=>{
      if(!active())return;
      const menu=e.target.closest('.mx-save');
      if(menu)return saveStock(e,menu);
      const el=e.target.closest('button');
      if(!el)return;
      const d=el.dataset;
      if(el.id==='mx-retry'){draw();return;}
      if(d.minis!==undefined){
        const viz=$('market-viz');
        const row=[...viz.querySelectorAll('.mx-row')].find(r=>r.offsetTop+r.offsetHeight>viz.scrollTop+33);
        cfg.minis=d.minis==='1';
        draw();
        if(row){
          const next=[...viz.querySelectorAll('.mx-row')].find(r=>r.dataset.group===row.dataset.group);
          if(next)viz.scrollTop=next.offsetTop-32;
        }
        return;
      }
      if(d.preview){timeframe(d.preview);return;}
      const row=el.closest('[data-group]');
      if(!row)return;
      const tv=row.dataset.group;
      if(el.hasAttribute('data-expand')){
        const viz=$('market-viz'),top=row.offsetTop-viz.scrollTop;
        if(expanded.has(tv))expanded.delete(tv);else expanded.add(tv);
        dismiss();paint();
        const next=[...viz.querySelectorAll('[data-group]')].find(r=>r.dataset.group===tv);
        viz.scrollTop=next.offsetTop-Math.max(top,32);
        next.querySelector('[data-expand]')?.focus({preventScroll:true});
      }else if(d.instrument){
        dismiss();stop();
        restore=$('market-viz').scrollTop;
        const group=visible.find(g=>g.tv===tv);
        if(d.instrument===tv)charts(visible,tv,group.name);
        else charts(constituents(members.members[tv],members.prices,false,bench).filter(r=>r.local),d.instrument,group.name);
      }
    });
    function key(e){
      if(/^[dwm]$/i.test(e.key)){
        e.preventDefault();
        if(!e.repeat)timeframe(e.key.toUpperCase());
        return true;
      }
      if(e.key==='Escape' && target){dismiss();e.preventDefault();return true;}
      if(!['ArrowUp','ArrowDown'].includes(e.key))return false;
      e.preventDefault();stop();
      const rows=[...$('market-viz').querySelectorAll('.mx-group button')];
      const at=rows.indexOf(e.target.closest('.mx-row')?.querySelector('.mx-group button'));
      const next=rows[at===-1?0:Math.max(0,Math.min(rows.length-1,at+(e.key==='ArrowDown'?1:-1)))];
      if(next){
        next.closest('.mx-row').scrollIntoView({block:'nearest'});
        next.focus({preventScroll:true});
        requestAnimationFrame(()=>{if(document.activeElement===next)preview(next);});
      }
      return true;
    }
    root.addEventListener('pointerover',e=>{
      if(!active()||loading||e.pointerType==='touch'||$('wlp').style.display==='block')return;
      const el=e.target.closest('[data-instrument]');
      if(el!==target){dismiss();if(el)preview(el);}
    });
    root.addEventListener('pointerleave',dismiss);
    root.addEventListener('focusin',e=>{
      if(active() && e.target.dataset.instrument && e.target.matches(':focus-visible'))preview(e.target);
    });
    root.addEventListener('focusout',e=>{if(e.target===target)dismiss();});
    // The Strength dialog is in the top layer. Put the preview inside that
    // dialog while it is open, and keep it transparent to clicks and scrolling.
    for(const panel of [$('setup-tbody'),$('pockets'),$('rrg-tbody')]){
      const selector='button[data-sc-chart],button[data-match],.rrg-identity';
      function showStock(e){
        if(e.pointerType==='touch')return;
        const button=e.target.closest(selector);
        const el=button?.querySelector('[data-trace]')?button:null;
        if(el===target)return;
        dismiss();
        if(el)preview(el);
      }
      panel.addEventListener('pointerover',showStock);
      panel.addEventListener('pointerleave',dismiss);
      panel.addEventListener('focusin',e=>{
        if(e.target.matches(':focus-visible'))showStock(e);
      });
      panel.addEventListener('focusout',e=>{if(e.target===target)dismiss();});
      panel.addEventListener('click',dismiss,true);
    }
    $('pockets').addEventListener('close',dismiss);
    document.addEventListener('scroll',dismiss,true);
    window.addEventListener('resize',dismiss);
    window.addEventListener('blur',dismiss);
    function preview(el){
      dismiss();
      const ticket=previewId;
      target=el;
      const trace=el.dataset.instrument?null:el.querySelector('[data-trace]');
      const tv=trace?.dataset.trace||el.dataset.instrument;
      const tf=trace?.dataset.tf||cfg?.preview;
      const through=trace?.dataset.end||end;
      const group=trace?null:visible.find(g=>g.tv===el.closest('[data-group]')?.dataset.group);
      const isGroup=tv===group?.tv, name=trace?.dataset.groupName||(isGroup?group.name:tv);
      if(!tv||!tf||!through||(!trace&&!group))return;
      timer=setTimeout(async()=>{
        let content;
        try{
          const data=await readPreview(tv,tf,through);
          if(ticket!==previewId)return;
          if(!data?.bars.length)throw Error();
          const last=data.bars.at(-1)[4];
          const av=data.lines?.avwap?.at(-1);
          const ret=trace?(av>0?(last/av-1)*100:null):isGroup?group.period:constituents([tv],members.prices,cfg.rank==='relative',bench)[0].value;
          const metric=trace?(ret==null?'':signed(ret)+' vs AVWAP'):period(cfg.span)+' '+signed(ret,unit());
          const profile=info(tv);
          const industry=profile.industry;
          const themes=profile.groups.filter(g=>g.category==='Theme').map(shortName);
          const contextLine=!trace && !isGroup && industry?
            '<div class="mx-context"><span>Industry · '+esc(industry)+'</span>'+
            (themes.length?'<span>Themes · '+esc(themes.slice(0,2).join(', '))+(themes.length>2?' +'+(themes.length-2):'')+'</span>':'')+'</div>':'';
          const detail=trace?.dataset.groupName?'Group':trace?(av>0?'Swing-high reference':'AVWAP unavailable'):isGroup?'Group':esc(shortName(group));
          const missing=trace?.dataset.periodStart?data.bars.at(-1)[0]!==trace.dataset.periodStart:data.last!==through;
          content='<div><strong>'+stockLabel(tv,name)+'</strong><span>'+fmt(last)+'</span><b class="'+hue(ret)+'">'+metric+'</b></div>'+
            contextLine+candles(data.bars,fmt,data.lines,data.anchor)+'<div><span>'+({D:'Daily',W:'Weekly',M:'Monthly'})[tf]+' · '+data.bars[0][0]+' → '+data.last+'</span>'+
            (missing?'<b class="dn">No close for selected period</b>':'<span>'+detail+'</span>')+'</div>';
        }catch{
          content='<div>'+esc(name)+' · No chart available through '+through+'</div>';
        }
        if(ticket!==previewId||!el.isConnected)return;
        (el.closest('dialog')||document.body).append(popup);
        popup.innerHTML=content;
        popup.hidden=false;
        const box=el.getBoundingClientRect(), w=popup.offsetWidth,h=popup.offsetHeight;
        const left=box.right+w+12<innerWidth?box.right+10:box.left-w-10;
        popup.style.left=Math.max(5,Math.min(innerWidth-w-5,left))+'px';
        popup.style.top=Math.max(5,Math.min(innerHeight-h-5,box.top+box.height/2-h/2))+'px';
      },115);
    }
    return {render,hide,reset,key,visible:()=>visible,loading:()=>loading};
  }

  function candles(bars,fmt,lines={},anchor){
    const extra=Object.values(lines).flat().filter(Number.isFinite);
    const low=Math.min(...bars.map(r=>r[3]),...extra),high=Math.max(...bars.map(r=>r[2]),...extra);
    const range=high-low||1,vol=Math.max(1,...bars.map(r=>r[5]));
    const step=354/Math.max(bars.length,24),width=step*.72;
    const y=p=>14+147*(high-p)/range;
    let svg='<svg viewBox="0 0 422 210" role="img" aria-label="Price candles and volume">';
    for(let i=0;i<4;i++){
      const p=high-range*i/3;
      svg+='<path d="M3 '+y(p)+'h355" stroke="#dfe7ee" stroke-dasharray="3 3"/><text x="420" y="'+(y(p)+4)+'" text-anchor="end">'+fmt(p)+'</text>';
      if(low===high)break;
    }
    bars.forEach(([,o,h,l,c,v],i)=>{
      const x=357-step*(bars.length-i-.5),color=c>=o?'#008465':'#d63e5d',height=v/vol*32;
      svg+='<path d="M'+x+' '+y(h)+'V'+y(l)+'" stroke="'+color+'"/><rect x="'+(x-width/2)+'" y="'+y(Math.max(o,c))+'" width="'+width+'" height="'+Math.max(1,Math.abs(y(o)-y(c)))+'" fill="'+color+'"/>'+
        '<rect x="'+(x-width/2)+'" y="'+(206-height)+'" width="'+width+'" height="'+height+'" fill="'+color+'" opacity=".52"/>';
    });
    let legend='';
    const x=i=>357-step*(bars.length-i-.5);
    for(const [name,color] of Object.entries(strokes)){
      const values=lines[name],av=name==='avwap';
      if(!values?.some(Number.isFinite))continue;
      svg+='<path d="'+linePath(values,x,y)+'" stroke="'+color+'" fill="none" stroke-linejoin="round" '+
        (av?'stroke-width="1.9" stroke-dasharray="5 3"':'stroke-width="1.4"')+'/>';
      if(av){
        const i=values.findIndex(Number.isFinite);
        if(anchor>=bars[0][0])svg+='<circle cx="'+x(i)+'" cy="'+y(values[i])+'" r="2.6" fill="'+color+'"/>';
      }
      const label=av?'AVWAP · '+anchor:name==='ema10'?'EMA 10':'EMA 20';
      legend+='<span style="color:'+color+'">'+label+' <b>'+fmt(values.at(-1))+'</b></span>';
    }
    return '<div class="mx-legend">'+legend+'</div>'+svg+'</svg>';
  }
  return {create,compare,constituents,sample,rotationEnd,sparkline,linePath,chartStrip,clearPreviews:()=>previews.clear()};
})();
if(typeof module!=='undefined')module.exports=MarketMatrix;
