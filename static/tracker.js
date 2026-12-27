/* Session review. Prices always use the benchmark's exact session dates. */
const MarketTracker = (() => {
  'use strict';
  const periods={1:'Today',5:'1W',21:'1M',63:'3M',126:'6M',252:'1Y'};
  const change=(a,b)=>a>0 && b>0 ? (b/a-1)*100 : null;
  const ticker=tv=>tv.split(':').at(-1);
  function compare([field,dir]){
    return (a,b)=>{
      const x=a[field],y=b[field];
      if(x==null || y==null)return (x==null)-(y==null);
      return dir*(typeof x==='string'?x.localeCompare(y):x-y) || a.name.localeCompare(b.name);
    };
  }
  const rs=typeof module!=='undefined'?require('./rs.js'):StockRS;
  const horizons=rs.periods;
  const leaderMin=80;
  const leaderClass=rs=>rs>=leaderMin?' class="rs-leader"':'';
  function rankView(primary,hidden,order){
    const visible=horizons.map((_,i)=>i).filter(i=>i===primary||!hidden.includes(i));
    const arrow=order[0]==='rs'?(order[1]<0?' ↓':' ↑'):'';
    const cells=values=>'<span class="tr-ranks">'+visible.map(i=>{
      const main=i===primary;
      const strong=values&&values[i]>=leaderMin;
      const text=values?(values[i]??'—'):horizons[i]+(main?arrow:'');
      return '<span class="'+(main?'tr-main':'tr-side')+(strong?' tr-strong':'')+'">'+text+'</span>';
    }).join('')+'</span>';
    return {cells,extra:visible.length-1};
  }
  function sessionIndex(dates,day){
    return day?Math.max(1,dates.findLastIndex(d=>d<=day)):dates.length-1;
  }
  function build(data,daily,windowData,span,index=data.groups[0]?.values.length-1){
    const rows=new Map();
    return data.groups.map(g=>{
      const stocks=(daily.members[g.tv]||[]).map(tv=>{
        if(!rows.has(tv)){
          const [prev,close,annual]=daily.prices[tv]||[];
          const [start,end]=windowData.prices[tv]||[];
          const ranks=daily.ranks ? daily.ranks[tv]||[] : [annual];
          rows.set(tv,{tv,name:ticker(tv),close,ranks,rs:ranks[daily.ranks?rs.initial:0],covered:!!daily.prices[tv],
            today:change(prev,close),move:change(start,end)});
        }
        return rows.get(tv);
      });
      const up=stocks.filter(r=>r.move>0).length,down=stocks.filter(r=>r.move<0).length;
      const valid=stocks.filter(r=>r.move!=null).length;
      return {tv:g.tv,name:g.name,values:g.values,stocks,up,down,valid,breadth:valid?up/valid:null,
        today:change(g.values[index-1],g.values[index]),move:change(g.values[index-span],g.values[index])};
    });
  }

  function create(host,root,shortName,activate){
    const {$,esc,tradingView,stockMark}=host;
    const orders={groups:['move',-1],stocks:['move',-1]};
    let box,data,cfg,span=1,model,groups=[],stocks=[],group,stock,preferred;
    let controller,revision=0,selection=0,warm,chartTimer;
    let index,day,playing=false,timer,debounce,shown,rank=rs.initial,keepStock,hasRanks;
    const windows=new Map();
    const frames=new Map();
    const prefKey='chartview.tracker',resumeKey=prefKey+'.resume';
    let hiddenRanks=[];
    try{
      const saved=JSON.parse(localStorage.getItem(prefKey+'.hiddenRanks'));
      if(Array.isArray(saved))hiddenRanks=saved;
    }catch{}
    let resume;
    function remember(){
      if(!box || !group)return;
      try{
        sessionStorage.setItem(resumeKey,JSON.stringify({family:cfg.group,group:group.tv,stock:stock?.tv,span,orders,day,rank}));
      }catch{}
    }
    const opts={tf:'D',type:'c',rsi:false,rankPane:false,hd:false,auto:true,drawing:false,expand,disarm};
    try{
      const saved=JSON.parse(localStorage.getItem(prefKey)||'{}');
      for(const key of ['tf','type','rsi','hd','rankPane','auto'])if(key in saved)opts[key]=saved[key];
    }catch{}
    const pct=v=>v==null?'—':'<b class="'+(v>0?'up':v<0?'dn':'')+'" title="'+v.toFixed(2)+'%">'+(v>0?'+':'')+v.toFixed(Math.abs(v)>=1000?0:Math.abs(v)>=100?1:2)+'%</b>';
    const segment=(name,items)=>'<div class="seg">'+Object.entries(items).map(([id,label])=>
      '<button data-tr="'+name+'" data-value="'+id+'">'+label+'</button>').join('')+'</div>';
    function mount(){
      box=document.createElement('div');
      box.className='tracker';
      box.innerHTML=`
        <div class="tr-bar">
          ${segment('span',periods)}
          <div id="tr-index"></div>
          <span class="lab-spacer"></span>
          <span class="tr-keys"><b>← →</b> Groups &nbsp; <b>↑ ↓</b> Stocks &nbsp; <b>X</b> Flag &nbsp; <b>F</b> Expand</span>
          <div id="tr-time" hidden>
            <input id="tr-date" type="date" aria-label="Replay date">
            <button data-tr="prev" title="Previous session (Shift + ←)">←</button>
            <button data-tr="play">Play</button>
            <button data-tr="next" title="Next session (Shift + →)">→</button>
            <input id="tr-seek" type="range" min="1" aria-label="Replay session">
            <button data-tr="forward" title="Reveal later bars and indicators in a lighter shade">Forward</button>
            <button data-tr="latest">Latest</button>
          </div>
          <button data-tr="replay" title="Replay with current members and filters">Replay</button>
        </div>
        <div class="tr-grid">
          <section class="tr-list"><div class="tr-title" id="tr-gt"></div><div id="tr-groups"></div></section>
          <section class="tr-list"><div class="tr-title" id="tr-st"></div><div id="tr-stocks"></div></section>
          <section class="tr-right">
            <div class="tr-tools">
              ${segment('tf',{D:'D',W:'W',M:'M',Q:'Q'})}
              ${segment('type',{c:'Candle',ha:'HA',l:'Line'})}
              <button data-tr="rsi" title="RSI spread (5 minus 14)">RSI Spread</button>
              <button data-tr="rankPane" title="Historical 3M and 1M stock ranks · expanded above 80">RS 3M/1M</button>
              <button data-tr="hd" title="Heikin Ashi delta and SMA 3">haDelta</button>
              <button data-tr="auto" title="Preview AVWAP from the weekly swing high where volume is available. Independent of setup qualification.">Auto AVWAP</button>
              <button data-tr="draw" title="Click a bar to manage pivots and AVWAPs. Alt-click works too.">+ Draw</button>
              <span class="lab-spacer"></span>
              <button data-tr="save" title="Flag, add to watchlist or journal">Flag / List</button>
              <button data-tr="expand" title="Expand chart (F)" aria-label="Expand chart">⛶</button>
            </div>
            <div class="tr-frame"><div id="tr-plot"></div><div id="tr-message"></div></div>
            <div id="tr-foot"></div>
          </section>
        </div>`;
      root.appendChild(box);
      $('tr-date').onchange=e=>{
        seek(sessionIndex(data.dates,e.target.value));
        e.target.blur();
      };
      $('tr-seek').oninput=e=>seek(+e.target.value,false,true);
      $('tr-seek').onchange=e=>e.target.blur();
      box.onchange=e=>{
        if(e.target.id!=='tr-rank')return;
        rank=+e.target.value;
        orders.stocks=['rs',-1];
        stockTable();highlight('tr-stocks',stocks.indexOf(stock));
      };
      box.onclick=click;
      box.oncontextmenu=e=>{
        const row=e.target.closest('[data-ts]');
        if(!row)return;
        e.preventDefault();
        selectStock(stocks[+row.dataset.ts]);
        menu(row);
      };
      controller=new AbortController();
    }
    function controls(){
      for(const b of box.querySelectorAll('[data-tr]')){
        const k=b.dataset.tr;
        if(['expand','save','prev','next','latest','play','replay','retry'].includes(k))continue;
        if(k==='span')b.disabled=+b.dataset.value>index;
        const on=k==='span'?+b.dataset.value===span:k==='draw'?opts.drawing:b.dataset.value?opts[k]===b.dataset.value:opts[k];
        b.classList.toggle('on',!!on);
        b.setAttribute('aria-pressed',String(!!on));
      }
    }
    const button=k=>box.querySelector('[data-tr="'+k+'"]');
    function timeline(){
      opts.replaying=!!day;
      if(!day)opts.forward=false;
      button('forward').setAttribute('aria-pressed',String(!!opts.forward));
      box.classList.toggle('tr-replay',!!day);
      $('tr-time').hidden=!day;
      button('replay').textContent=day?'Exit replay':'Replay';
      button('replay').setAttribute('aria-pressed',String(!!day));
      $('perf-charts').textContent=day?'Open latest charts':'Open charts';
      if(!day)return;
      const last=data.dates.length-1;
      Object.assign($('tr-date'),{min:data.dates[1],max:data.dates[last],value:day});
      Object.assign($('tr-seek'),{max:last,value:index});
      button('prev').disabled=index<=1;
      button('play').disabled=button('next').disabled=button('latest').disabled=index>=last;
      button('play').textContent=playing?'Pause':'Play';
    }
    function pause(){
      clearTimeout(timer);
      playing=false;
      if(box)button('play').textContent='Play';
    }
    // Stage prices, ranks and the chart together. Keep the displayed date
    // unchanged until the whole session can be painted in one pass.
    let pendingStep=null;
    async function prepare(at){
      const n=span>at?1:span;
      const [daily,period]=await Promise.all([snapshot(1,at),snapshot(n,at),loadFrame(stock.tv,data.dates[at])]);
      if(!daily.ranks)throw Error('Missing historical ranks');
      return build(data,daily,period,n,at);
    }
    async function step(delta){
      pause();
      if(!model||!stock)return seek(index+delta);
      const next=Math.max(1,Math.min(data.dates.length-1,(pendingStep??index)+delta));
      if(pendingStep!=null){pendingStep=next;return;}
      const ticket=selection;
      pendingStep=next;
      try{
        while(ticket===selection&&pendingStep!==index){
          const at=pendingStep,ready=await prepare(at);
          if(ticket===selection&&at===pendingStep)return seek(at,false,false,ready);
        }
      }catch{
        if(ticket===selection)host.toast('Could not load that session. Try again.');
      }finally{
        if(ticket===selection)pendingStep=null;
      }
    }
    async function schedule(){
      clearTimeout(timer);
      if(!playing||!stock)return;
      const ticket=selection,next=index+1,start=performance.now();
      let ready;
      try{
        ready=await prepare(next);
      }catch{
        if(ticket===selection){pause();host.toast('Could not load the next session. Try Play again.');}
        return;
      }
      if(playing&&ticket===selection)
        timer=setTimeout(()=>seek(next,true,false,ready),Math.max(0,500-(performance.now()-start)));
    }
    function seek(i,automatic=false,drag=false,ready=null){
      clearTimeout(debounce);
      const last=data.dates.length-1;
      if(!automatic||i>=last)pause();
      index=i==null?last:Math.max(1,Math.min(last,i));
      day=i==null?null:data.dates[index];
      if(span>index)span=1;
      keepStock=stock?.tv||keepStock;
      model=ready;
      ++revision;
      cancelChart();
      opts.drawing=false;
      timeline();
      if(drag){
        // The slider already shows the new date. Don't leave the prior session visible.
        box.classList.add('tr-seeking');
        debounce=setTimeout(()=>render(data,cfg,preferred),95);
      }else render(data,cfg,preferred);
    }
    function hide(preserveDay=false){
      if(!box)return;
      ++revision;
      pause();
      clearTimeout(debounce);
      if(!preserveDay){day=null;rank=rs.initial;opts.forward=false;}
      if($('perf-charts'))$('perf-charts').textContent='Open charts';
      cancelChart();
      controller.abort();
      windows.clear();
      frames.clear();
      keepStock=shown=null;
      box.remove();
      opts.drawing=false;
      box=data=model=group=stock=resume=null;
      groups=stocks=[];
    }
    function snapshot(n,at=index){
      const key=at+':'+n+':'+host.adrFilter.key;
      if(!windows.has(key)){
        const query=new URLSearchParams({group:cfg.group,start:data.dates[at-n],end:data.dates[at],...(n===1?host.adrFilter.params:{})});
        if(n===1)query.set('tracker','1');
        const job=chartRequest('/api/matrix?'+query,{signal:controller.signal}).then(r=>{
          if(!r.ok)throw Error('Could not read member prices');
          return r.json();
        });
        windows.set(key,job);
        job.catch(()=>{if(windows.get(key)===job)windows.delete(key);});
        if(windows.size>12)windows.delete(windows.keys().next().value);
      }
      return windows.get(key);
    }
    const frameKey=(tv,date)=>date+':'+tv+(opts.forward?':forward':'');
    async function loadFrame(tv,date){
      const key=frameKey(tv,date),signal=controller.signal;
      if(frames.has(key))return frames.get(key);
      const chart=await host.trackerFrame(tv,date,signal,!!opts.forward);
      if(!signal.aborted){
        frames.set(key,chart);
        if(frames.size>12)frames.delete(frames.keys().next().value);
      }
      return chart;
    }
    async function render(series,config,active){
      if(!box){
        mount();
        try {
          const item=JSON.parse(sessionStorage.getItem(resumeKey));
          sessionStorage.removeItem(resumeKey);
          if(item?.family===config.group && periods[item.span]){
            resume=item;
            span=item.span;
            day=item.day;
            rank=item.rank??rs.initial;
            Object.assign(orders,item.orders);
          }
        }catch{}
      }
      box.classList.remove('tr-seeking');
      data=series;cfg=config;preferred=resume?.group||active;
      index=sessionIndex(data.dates,day);
      if(day)day=data.dates[index];
      if(span>index)span=1;
      timeline();
      const ticket=++revision,ref=data.reference,meta=host.context().meta;
      const end=data.dates[index],start=data.dates[index-span];
      $('perf-source').textContent=(day?'Replay · Current universe & members · ':'Latest session · ')+end+'  /  '+periods[span]+' vs '+start+
        (meta.major_only?'  /  Major stocks · '+(meta.market==='us'?'$1B+ · $25M turnover':'₹5,000 Cr+'):'');
      $('perf-source').title=day?'RS uses closes through '+end+' for stocks in the current universe. Membership and size filters are current, so historical screens can have survivorship bias.':'Member counts use the selected stock filter. Group returns and RS use the full group and market.';
      controls();
      if(!model){
        cancelChart();
        if(!day)$('tr-groups').scrollTop=0;
        group=stock=null;groups=stocks=[];
        $('tr-groups').textContent=$('tr-stocks').textContent='';
        $('tr-gt').textContent='Reading members…';
        $('tr-st').textContent='Stocks';
        $('tr-index').textContent='';
        message('Reading closing prices…');
        try{
          const [daily,windowData]=await Promise.all([snapshot(1),snapshot(span)]);
          if(ticket!==revision)return;
          hasRanks=!!daily.ranks;
          if(!hasRanks)rank=0;
          if(day&&!hasRanks){
            pause();
            return message('Restart Chartview to enable Tracker replay.');
          }
          model=build(data,daily,windowData,span,index);
        }catch{
          if(ticket!==revision)return;
          pause();
          windows.clear();
          $('tr-gt').textContent='Prices unavailable';
          return message('Could not load members. <button class="btn" data-tr="retry">Retry</button>');
        }
      }
      const q=cfg.q.trim().toUpperCase();
      // Rank before search and pins, using only prices through this replay session.
      Leadership.markets(model,ref,index,span,(g,i,j)=>change(g.values[i],g.values[j]),cfg.rankLag);
      groups=model.filter(g=>!cfg.only||cfg.favorites.includes(g.tv)).map(g=>{
        if(!q||g.name.toUpperCase().includes(q))return g;
        const matches=g.stocks.filter(s=>(q.includes(':')?s.tv:s.name).includes(q));
        return matches.length?{...g,matches}:null;
      }).filter(Boolean);
      $('tr-index').innerHTML=esc(ref.name)+' '+pct(change(ref.values[index-span],ref.values[index]))+
        '<span class="tr-summary"> <span class="up">↑ '+groups.filter(g=>g.move>0).length+'</span> / <span class="dn">↓ '+groups.filter(g=>g.move<0).length+'</span> groups</span>';
      groupTable();
      selectGroup(groups.find(g=>g.tv===preferred)||groups.find(g=>g.stocks.length)||groups[0],resume?.stock||keepStock||stock?.tv);
      keepStock=null;
      resume=null;
    }
    function table(kind,cols,body){
      const [field,dir]=orders[kind];
      $('tr-'+kind).innerHTML=body?'<table><thead><tr>'+cols.map(([id,label,tip])=>
        '<th><button title="'+esc(tip||label)+'" data-kind="'+kind+'" data-field="'+id+'"'+
        (id===field?' class="sorted"':'')+'>'+label+(id===field&&id!=='rs'?(dir<0?' ↓':' ↑'):'')+'</button></th>').join('')+
        '</tr></thead><tbody>'+body+'</tbody></table>':'<div class="tr-empty">No '+kind+' in this view</div>';
    }
    function groupTable(){
      groups.sort(compare(orders.groups));
      $('tr-gt').innerHTML=esc(host.groupTitles[cfg.group])+' <small>'+groups.length+'</small>';
      const cols=[['name','Group'],['breadth','Up / Dn','Sort by share rising over the selected period'],[span===1?'move':'today','Today']];
      if(span!==1)cols.push(['move',periods[span]]);
      const prior=data.dates[index-cfg.rankLag];
      cols.push(['gain','Rank Δ','Sort by places gained in '+periods[span]+' return rank over '+cfg.rankLag+' sessions']);
      function movement(g){
        const tip=periods[span]+' return rank · '+(g.gain==null?'No comparable ranks':
          prior+' #'+g.was+' → '+data.dates[index]+' #'+g.rank);
        const delta=g.gain==null?'–':g.gain===0?'→':(g.gain>0?'↑':'↓')+Math.abs(g.gain);
        return '<td class="tr-shift" title="'+esc(tip)+'">'+(g.rank==null?'—':'#'+g.rank)+
          ' <b class="'+(g.gain>0?'up':g.gain<0?'dn':'')+'">'+delta+'</b></td>';
      }
      table('groups',cols,
        groups.map((g,i)=>'<tr data-tg="'+i+'"><td title="'+esc(g.name)+'">'+esc(shortName(g))+'</td>'+
        '<td title="'+g.up+' up, '+g.down+' down, '+(g.valid-g.up-g.down)+' flat, '+(g.stocks.length-g.valid)+' missing">'+
        (g.valid?'<span class="up">'+g.up+'</span> / <span class="dn">'+g.down+'</span><i style="--rise:'+100*g.breadth+'%;--fall:'+100*g.down/g.valid+'%"></i>':'—')+
        '</td><td>'+pct(g.today)+'</td>'+(span===1?'':'<td>'+pct(g.move)+'</td>')+movement(g)+'</tr>').join(''));
    }
    function stockTable(){
      for(const r of stocks)r.rs=r.ranks[rank];
      stocks.sort(compare(orders.stocks));
      $('tr-st').innerHTML=group?'<span title="'+esc(group.name)+'">'+esc(group.name)+'</span><small>'+
        (group.matches?stocks.length+' / ':'')+group.stocks.length+(group.stocks.length===1?' stock':' stocks')+'</small>':'Stocks';
      const view=rankView(rank,hasRanks?hiddenRanks:[1,2],orders.stocks);
      box.style.setProperty('--tr-extra',view.extra*24+'px');
      if(group&&hasRanks)$('tr-st').insertAdjacentHTML('beforeend',rs.picker('tr-rank',rank)+
        '<div class="tr-compare">'+horizons.map((h,i)=>i===rank?'':'<button data-compare="'+i+
          '" aria-pressed="'+!hiddenRanks.includes(i)+'" title="Show or hide '+h+' RS alongside '+horizons[rank]+'">'+h+'</button>').join('')+'</div>');
      const rankTip='Sort by '+horizons[rank]+' RS · '+data.dates[index]+' · Blue circles for comparison RS ≥ '+leaderMin+' · Green fill for '+horizons[rank]+' RS ≥ '+leaderMin;
      const cols=[['name','Symbol'],['rs',view.cells(),rankTip],[span===1?'move':'today','Today']];
      if(span!==1)cols.push(['move',periods[span]]);
      table('stocks',cols,stocks.map((r,i)=>'<tr data-ts="'+i+'"'+leaderClass(r.rs)+'><td title="'+esc(r.tv)+' · Right-click to flag or save">'+
        '<span data-tr-mark="'+esc(r.tv)+'">'+stockMark(r.tv)+'</span>'+tradingView.link(r.tv,r.name,opts.tf,opts.type)+'</td>'+
        '<td title="'+data.dates[index]+' · '+rs.tip(r.ranks)+'">'+view.cells(r.ranks)+'</td>'+
        '<td>'+pct(r.today)+'</td>'+(span===1?'':'<td>'+pct(r.move)+'</td>')+'</tr>').join(''));
    }
    function highlight(id,at){
      const area=$(id);
      area.querySelector('.picked')?.classList.remove('picked');
      const row=area.querySelector('tbody')?.rows[at];
      if(!row)return;
      row.classList.add('picked');
      const top=row.offsetTop-area.querySelector('thead').offsetHeight;
      if(top<area.scrollTop)area.scrollTop=top;
      else if(row.offsetTop+row.offsetHeight>area.scrollTop+area.clientHeight)
        area.scrollTop=row.offsetTop+row.offsetHeight-area.clientHeight;
    }
    function selectGroup(g,keep){
      group=g;
      preferred=g?.tv||'';
      activate(preferred);
      highlight('tr-groups',groups.indexOf(group));
      stocks=[...(g?.matches||g?.stocks||[])];
      stockTable();
      if(!day||!keep)$('tr-stocks').scrollTop=0;
      selectStock(stocks.find(r=>r.tv===keep)||stocks[0]);
    }
    function cancelChart(){
      pendingStep=null;
      ++selection;
      clearTimeout(chartTimer);clearTimeout(warm);clearTimeout(timer);
    }
    function message(html){
      $('tr-message').hidden=!html;
      $('tr-message').innerHTML=html;
      $('tr-plot').hidden=!!html;
      $('perf-charts').disabled=!stocks.some(r=>r.close!=null);
      box.querySelector('[data-tr="save"]').disabled=!stock;
      button('draw').disabled=!!html||!!day;
      if(html)$('tr-foot').textContent='';
    }
    function selectStock(row){
      cancelChart();
      stock=row;
      disarm();
      const i=stocks.indexOf(row);
      highlight('tr-stocks',i);
      if(!row){pause();return message(host.adrFilter.active?'No matching stocks. Try another group or change the filters.':'No matching stocks. Try another group or clear the filters.');}
      const current=selection;
      function plot(chart){
        if(current!==selection)return;
        shown=chart;
        if(!chart){
          schedule();
          return message('No local chart for '+esc(row.tv)+(day?' through '+day:''));
        }
        message('');
        host.trackerPlot($('tr-plot'),opts,chart);
        footer();
        if(day)return schedule();
        warm=setTimeout(()=>{
          const next=[i+1,i+2,i+3,i-1,i-2].map(j=>stocks[j]?.tv).filter(Boolean);
          if(next.length)host.trackerLoad(next).catch(()=>{});
        },45);
      }
      const key=frameKey(row.tv,day);
      if(day&&frames.has(key))return plot(frames.get(key));
      if(!day&&host.trackerPeek(row.tv))return plot(host.trackerPeek(row.tv));
      if(day&&!row.covered)return plot(null);
      message('Loading '+esc(row.name)+'…');
      chartTimer=setTimeout(async()=>{
        try{
          if(day)return plot(await loadFrame(row.tv,day));
          await host.trackerLoad([row.tv]);
          plot(host.trackerPeek(row.tv));
        }catch{
          if(current===selection){
            pause();
            message('Could not load chart. <button data-tr="retry" class="btn">Retry</button>');
          }
        }
      },30);
    }
    function footer(){
      const chart=stock && shown;
      if(!chart||!$('tr-message').hidden)return;
      const anchor=chart.preview_av?.d,info=host.info(stock.tv);
      const label=chart.last_day!==data.dates[index]?'Last bar '+chart.last_day:info.industry||info.sector||stock.tv;
      $('tr-foot').innerHTML=opts.drawing?'Click a bar for pivot or AVWAP · Esc to cancel':
        '<span>'+esc(label)+'</span>'+(opts.auto?'<span class="'+(anchor?'tr-anchor':'')+'">'+
        (anchor?'Swing AVWAP · '+esc(anchor):'No swing AVWAP')+'</span>':'')+
        '<span class="lab-spacer"></span><span>'+(day?'Replay · Shift + ← → to step':'Alt + click to draw')+'</span>';
    }
    function disarm(){
      if(!opts.drawing)return;
      opts.drawing=false;controls();footer();
    }
    function expand(){
      const full=box.classList.toggle('tr-full');
      const btn=box.querySelector('[data-tr="expand"]');
      btn.textContent=full?'Restore':'⛶';
      btn.title=full?'Restore lists (F)':'Expand chart (F)';
      btn.setAttribute('aria-label',btn.title);
    }
    function menu(anchor){
      pause();
      if(stock)host.stockMenu(anchor,stock.tv,data.dates[index]);
    }
    function open(){
      const rows=stocks.filter(r=>r.close!=null);
      if(rows.length)host.charts(rows,null,group.name);
    }
    function click(e){
      const el=e.target.closest('button,[data-tg],[data-ts]');
      if(!el)return;
      const {tg,ts,field,kind,tr,value}=el.dataset;
      if(el.dataset.compare!=null){
        const i=+el.dataset.compare;
        hiddenRanks=hiddenRanks.includes(i)?hiddenRanks.filter(n=>n!==i):[...hiddenRanks,i];
        try{localStorage.setItem(prefKey+'.hiddenRanks',JSON.stringify(hiddenRanks));}catch{}
        stockTable();highlight('tr-stocks',stocks.indexOf(stock));
        return;
      }
      if(tr==='forward'){
        pause();opts.forward=!opts.forward;timeline();
        return selectStock(stock);
      }
      if(tr==='replay')return seek(day?null:data.dates.length-1);
      if(tr==='prev'||tr==='next')return step(tr==='next'?1:-1);
      if(tr==='latest')return seek(data.dates.length-1);
      if(tr==='play'){
        if(playing)return pause();
        if(pendingStep!=null)return;
        playing=true;timeline();schedule();return;
      }
      if(tg!=null)return selectGroup(groups[+tg]);
      if(ts!=null){
        if(e.target.closest('[data-cv-tv]'))pause();
        return selectStock(stocks[+ts]);
      }
      if(field){
        const [old,dir]=orders[kind];
        orders[kind]=[field,old===field?-dir:field==='name'?1:-1];
        if(kind==='groups'){groupTable();highlight('tr-groups',groups.indexOf(group));}
        else{stockTable();highlight('tr-stocks',stocks.indexOf(stock));}
        return;
      }
      if(tr==='retry')return model?selectStock(stock):render(data,cfg,preferred);
      if(tr==='save'){e.stopPropagation();return menu(el);}
      if(tr==='expand')return expand();
      if(tr==='draw'){
        opts.drawing=!opts.drawing;controls();footer();return;
      }
      if(tr==='span'){
        if(span===+value || +value>index)return;
        pause();
        span=+value;model=null;keepStock=stock?.tv||keepStock;
        orders.groups=['move',-1];
        if(orders.stocks[0]!=='rs')orders.stocks=['move',-1];
        return render(data,cfg,preferred);
      }
      if(['tf','type','rsi','hd','rankPane','auto'].includes(tr)){
        opts[tr]=value||!opts[tr];
        const {tf,type,rsi,hd,rankPane,auto}=opts;
        if(tr==='tf'||tr==='type')tradingView.refresh($('tr-stocks'),tf,type);
        try{localStorage.setItem(prefKey,JSON.stringify({tf,type,rsi,hd,rankPane,auto}));}catch{}
        controls();
        if(stock)selectStock(stock);
      }
    }
    function key(e){
      if(!box||host.anyPopOpen()||e.altKey||e.metaKey||e.ctrlKey||e.target.closest('input,select,textarea,[contenteditable]'))return false;
      const k=e.key.toLowerCase();
      if(k==='escape'&&opts.drawing)disarm();
      else if(k==='f'||(k==='escape'&&box.classList.contains('tr-full')))expand();
      else if(day&&k==='escape')seek(null);
      else if(day&&e.shiftKey&&['arrowleft','arrowright'].includes(k))step(k==='arrowright'?1:-1);
      else if(k==='x'&&stock){if(!e.repeat)host.trackerFlag(stock.tv);}
      else if(['arrowleft','arrowright'].includes(k)){
        const g=groups[groups.indexOf(group)+(k==='arrowright'?1:-1)];
        if(g)selectGroup(g);
      }else if(['arrowup','arrowdown','home','end'].includes(k)){
        const r=stocks[k==='home'?0:k==='end'?stocks.length-1:stocks.indexOf(stock)+(k==='arrowdown'?1:-1)];
        if(r)selectStock(r);
      }else if(['d','w','m','q'].includes(k))box.querySelector('[data-tr="tf"][data-value="'+k.toUpperCase()+'"]').click();
      else return false;
      e.preventDefault();
      return true;
    }
    function refilter(){
      pause();
      if(host.adrFilter.params.spread)opts.rsi=true;
      clearTimeout(debounce);
      keepStock=stock?.tv;
      model=null;
    }
    return {render,hide,key,open,remember,refilter};
  }
  return {create,build,compare,sessionIndex,leaderClass,rankView};
})();
if(typeof module!=='undefined')module.exports=MarketTracker;
