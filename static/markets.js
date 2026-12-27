/* All calculations below use exact common trading dates and stored real closes. */
window.createMarkets = function createMarkets(host) {
  'use strict';
  const {$,esc,fmt,fpct,fraction,toast,downloadTxt,context,charts}=host;
  const root=$('tab-markets'), modal=$('pockets');
  const types=host.groupTitles;
  function familyHint(){
    const us=context().meta.market==='us';
    const hints={
      ind:'One primary business per stock. Compare equal-weight peers and check how many are rising.',
      idx:'Your own equal-weight baskets. Create a watchlist starting with “IDX ” to add one.',
      ...(us?{
        major:'Six benchmarks and six key sectors. Use Major stocks separately to filter the members.',
        Broad:'Compare US benchmarks by size and exchange. Members follow your stock screen.',
        Sector:'Compare broad businesses such as chips, financials and energy. Use Industries for closer peers.',
        Theme:'A stock can fit several stories. Data centers link chips, power, cooling and real estate.',
        ref:'All US benchmarks, sectors and themes, counted once. Industries and My IDX are separate.'
      }:{
        major:'Start here. A shortlist of broad, sector and theme indices, also listed in their own tabs.',
        Broad:'Which size is leading? Compare large, mid, small and microcap Nifty indices.',
        Sector:'Find leading business areas, such as banks or IT. Open Industries to compare closer peers.',
        Theme:'Nifty baskets can span industries. Defence includes electronics, aircraft and shipbuilders.',
        ref:'All tracked Nifty indices, counted once. Industries and My IDX are separate.'
      })
    };
    return '<span class="m-family-hint">'+esc(hints[cfg.group]||'')+'</span>';
  }
  function stockQuery(text){
    const us=context().meta.market==='us';
    const q=text.trim().toUpperCase();
    if(!q)return '';
    const ticker=us?q.replace('-', '.'):q.replace(/[&-]/g,'_');
    for(const ex of (us?['NASDAQ','NYSE']:['NSE','BSE'])){
      const tv=ex+':'+ticker, record=host.info(tv);
      if(record.industry||record.groups.length)return tv;
    }
    return '';
  }
  // Keys are stable across dates, rank changes, subsets, and saved views.
  const colors=new Map();
  function paintSeries(tickers,hex){
    const palette=hex.split(' ');
    tickers.split(' ').forEach((id,i)=>colors.set('IDX:REF_'+id,'#'+palette[i]));
  }
  paintSeries('NIFTY NIFTYJR CNXMIDCAP CNXSMALLCAP CNX100 CNX200 CNX500 NIFTY_MICROCAP250 NIFTYMIDCAP150 NIFTYSMLCAP250',
    '204dc1 c13779 008e9b e18a08 5b5882 049453 9644d4 c04d32 177cc2 959000');
  paintSeries('BANKNIFTY CNXIT CNXAUTO CNXMETAL CNXENERGY CNXPHARMA CNXFMCG CNXREALTY NIFTY_CHEMICALS NIFTY_CONSR_DURBL CNXFINANCE NIFTY_HEALTHCARE CNXMEDIA NIFTY_OIL_AND_GAS NIFTYPVTBANK CNXPSUBANK',
    '18385f 7647d5 e24e29 61758f 0a8e53 0c94da 8e9204 953581 e0a00d 4b68eb ad363d 00a99e d94589 975534 1858b8 548334');
  paintSeries('NIFTY_CAPITAL_MKT CNXCOMMODITIES CNXCONSUMPTION NIFTY_IND_DEFENCE NIFTY_IND_DIGITAL NIFTY_INDIA_MFG CNXINFRA NIFTY_IPO CNXMNC CNXPSE',
    '344aba a65f39 df8124 517a2e 8f51cb 078d79 bb3870 157bb9 db4144 495f74');
  paintSeries('SPX NDX DJI MID IXIC RUT SOX AIQ BKCH DRAM',
    '204dc1 00a295 233756 ca4876 589118 e59911 793ed0 0c94da e45227 9c327d');
  paintSeries('XLK XLC XLF XLV XLE XLB XLI XLP XLY XLU XLRE',
    '1a5eda c13779 18385f 009f8d e68e08 a15836 687e9a 8b9209 dd5032 138b42 0b94cf');
  paintSeries('SMH BOTZ CLOU BUG LIT URA COPX SIL',
    '673ec2 193f6e 059b93 c33e5d 408640 dd9200 975039 647997');
  function ink(g){
    if(colors.has(g.tv))return colors.get(g.tv);
    let hash=2166136261;
    for(const ch of g.tv)hash=Math.imul(hash^ch.charCodeAt(0),16777619)>>>0;
    return 'hsl('+hash%360+' 67% '+(37+(hash>>>10)%14)+'%)';
  }
  const dot=g=>cfg.colors==='series'?'<i class="series-dot" style="--ink:'+ink(g)+'"></i>':'';
  const spans=[1,5,10,21,63,126,252];
  const shortDates=['1D','1W','10D','1M','3M','6M','1Y'];
  const button=(id,text,cls='',title='')=>'<button id="'+id+'" class="btn '+cls+'" title="'+esc(title)+'">'+text+'</button>';
  const tabs=(key,opts,active)=>'<div class="seg">'+Object.entries(opts).map(([id,t])=>'<button data-'+key+'="'+id+'" class="'+(id===active?'on':'')+'">'+esc(t)+'</button>').join('')+'</div>';
  const hue=v=>v>0?'up':v<0?'dn':'';
  const signed=(v,unit='%')=>v==null?'-':(v>0?'+':'')+v.toFixed(2)+unit;
  const pc=(n,d)=>d?(100*n/d).toFixed(1)+'%':'-';
  const paused='&#9654; Play';
  const spanPct=(g,i,j)=> g?.values[i]>0 && g?.values[j]>0 ? (g.values[j]/g.values[i]-1)*100:null;
  const tvLink=g=>g.link?'<a href="https://www.tradingview.com/chart/?symbol='+encodeURIComponent(g.link)+'" target="_blank" rel="noopener" title="Open on TradingView">'+esc(g.link)+' &#8599;</a>':'Equal weight';
  const shortName=g=>g.name.replace(/^Nifty /,'').replace(' Index','').replace('Financial Services','Financials').replace('Consumer Discretionary','Discretionary').replace('PHLX Semiconductor','PHLX Semi').replace('Nasdaq Composite','Nasdaq Comp.').replace('Consumer Durables','Durables').replace('Healthcare','Health Care').replace('Discretionary','Discret.').replace('Communication Services','Comms').replace('Technology','Tech');
  let cfg,data,token=0,active='',timer=null,sorted=[],pick='',pane='sector',pocketSeq=0,rosterPage=0;
  const components=new Map();
  // Only physical pointer movement can change the preview. Re-ranking under
  // a stationary pointer must keep tracking the same ticker.
  let hover='', locked='', pointer='', lastDay='';
  const focused=()=>locked||(cfg.mode==='bars' && hover);
  const signalNames={leader:'Leader',rising:'Emerging',entry:'New top 5'};
  const tag=k=>'<em class="lead-tag '+k+'">'+signalNames[k]+'</em>';
  const badge=(g,compact=false)=>compact?(g.entry?tag('entry'):g.rising?tag('rising'):g.leader?tag('leader'):''):
    Object.keys(signalNames).filter(k=>g[k]).map(tag).join(' ');
  const moveText=g=>g.gain==null?'':g.gain===0?' →':g.gain>0?' ↑'+g.gain:' ↓'+(-g.gain);
  const rankLabel=g=>g.rank==null?'—':'#'+g.rank+moveText(g);
  const marketRules='Ranks use the selected rolling return across the whole category, even when filtered. Arrows and badges compare with the selected Rank Δ period (1W = 5 sessions, 1M = 21). Leader = top 5, positive and beating the benchmark. New top 5 = up from below fifth, even in a falling market. Emerging = positive, beating the benchmark, up 3+ ranks with improving excess return.';
  function clearFocus(){
    locked=hover='';
    highlight();
  }
  // Trace the same rolling window through the selected date. Missing days break the line.
  function rankTrail(g,end){
    const start=Math.max(cfg.span,end-20),n=data.groups.length;
    if(end<=start||n<2)return '';
    let path='',pen='M',last='',points=0;
    for(let j=start;j<=end;j++){
      const v=spanPct(g,j-cfg.span,j);
      if(v==null){pen='M';continue;}
      let rank=1,count=0;
      for(const other of data.groups){
        const r=spanPct(other,j-cfg.span,j);
        if(r!=null){count++;if(r>v)rank++;}
      }
      if(count<n*.8){pen='M';continue;}
      const x=3+106*(j-start)/(end-start), y=3+20*(rank-1)/(n-1);
      path+=pen+x.toFixed(1)+' '+y.toFixed(1);pen='L';points++;
      if(j===end)last='<circle cx="109" cy="'+y+'" r="2.5" fill="currentColor"/>';
    }
    return points>1?'<svg class="rank-trail" viewBox="0 0 112 26" role="img" aria-label="Rolling rank, first place at top"><title>Rank from '+data.dates[start]+' to '+data.dates[end]+'. Higher is better. Gaps indicate missing data or low coverage.</title><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="1.7"/>'+last+'</svg>':'';
  }
  function highlight(){
    const viz=$('market-viz'), id=focused();
    if(!viz||cfg.mode==='matrix')return;
    const g=sorted.find(s=>s.tv===(id||active));
    viz.classList.toggle('isolating',!!id);
    for(const b of viz.querySelectorAll('.p-col')){
      b.classList.toggle('selected',b.dataset.series===g?.tv);
      b.setAttribute('aria-pressed',String(b.dataset.series===locked));
    }
    const line=$('focus-line');
    $('bar-tools').hidden=!sorted.length;
    $('perf-colors').closest('label').hidden=cfg.mode!=='bars';
    line.hidden=false;
    if(!id)line.innerHTML='<span>'+(cfg.mode==='bars'?'Hover to preview · Click to lock':'Click a row to isolate · Click again to release')+' · ← → step through sessions</span>';
    else if(g){
      const j=endIndex();
      const ranked=data.groups.filter(x=>x.now!=null);

      const rank=g.period==null?null:g.rank;
      const change=g.gain??0;
      line.innerHTML='<strong>'+dot(g)+esc(g.name)+'</strong>'+badge(g)+
        (rank==null?'No data for this window':'<b>Rank '+rank+' / '+ranked.length+'</b> <span class="'+hue(change)+'">'+
         (g.was==null?'No comparable prior rank':'#'+g.was+' → #'+g.rank+' over '+cfg.rankLag+' sessions')+'</span>')+
        (locked?rankTrail(g,j):'')+'<span class="lab-spacer"></span>'+(locked?button('clear-focus','Unlock &nbsp; Esc'):'Click to lock');
    }
    detail(g,endIndex());
  }
  root.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'||locked||!cfg||cfg.mode!=='bars')return;
    const pos=e.clientX+','+e.clientY;
    if(pointer===pos)return;
    pointer=pos;
    const id=e.target.closest('.p-col')?.dataset.series||'';
    if(id===hover)return;
    hover=id;highlight();
  });
  root.addEventListener('pointerleave',()=>{if(hover){hover='';pointer='';highlight();}});
  function follow(viz,oldBox){
    const selected=viz.querySelector('.p-col.selected');
    if(!selected)return;
    const box=selected.getBoundingClientRect(),clip=viz.getBoundingClientRect();
    if(box.left<clip.left||box.right>clip.right)viz.scrollLeft+=box.left+box.width/2-clip.left-clip.width/2;
    if(!oldBox||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const bar=selected.querySelector('i'), now=bar.getBoundingClientRect();
    const dx=oldBox.x-now.x,dy=oldBox.y-now.y;
    const opts={duration:185,easing:'ease-out'};
    if(Math.abs(dx)<clip.width){
      bar.animate([{transform:'translate('+dx+'px,'+dy+'px) scaleY('+(oldBox.height/now.height)+')',transformOrigin:'top'},{transform:'none',transformOrigin:'top'}],opts);
      selected.querySelector('span').animate([{translate:dx+'px'}, {translate:'0px'}],opts);
    }
  }
  const storeKey=()=>'chartview.v16_2.performance.'+(context().meta.market||'in');
  const save=()=>{try{localStorage.setItem(storeKey(),JSON.stringify({...cfg,day:null,q:''}));}catch{}};
  const tracker=MarketTracker.create(host,root,shortName,tv=>{active=tv;});
  const matrix=MarketMatrix.create({adrFilter:host.adrFilter,root,$,esc,fmt,signed,hue,shortName,badge,draw,save,stop,charts,info:host.info,stockQuery,tradingView:host.tradingView,stockLabel:host.stockLabel,stockMenu:host.stockMenu,stockMark:host.stockMark,
    period:n=>shortDates[spans.indexOf(n)]||n+'D'});
  const load=()=>{
    if(cfg)return;
    cfg={rankLag:5,colors:'series',group:'major',mode:'bars',rank:'return',span:10,day:null,q:'',sort:'period',dir:-1,favorites:[],only:false,matrixSort:'strong',preview:'D'};
    try{Object.assign(cfg,JSON.parse(localStorage.getItem(storeKey())||localStorage.getItem(storeKey().replace("v16_2","v16")))||{});}catch{}
  };
  function stop(){clearInterval(timer);timer=null;if($('perf-play'))$('perf-play').innerHTML=paused;}
  function show(tab){
    tracker.hide();
    matrix.reset();
    clearTimeout(memberTimer);windows.clear();stop();token++;hover=pointer=lastDay="";
    if(tab!=='markets')return;
    components.clear();
    load();
    fetchSeries();
  }
  async function fetchSeries(){
    matrix.hide();
    tracker.hide(cfg.mode==='tracker');
    root.classList.remove('matrix-mode','tracker-mode');
    const ticket=++token;
    stop();
    root.innerHTML='<div class="lab-empty">Reading local price history...</div>';
    try{
      const response=await chartRequest('/api/performance?group='+encodeURIComponent(cfg.group));
      if(!response.ok)throw Error('Market series unavailable');
      const result=await response.json();
      if(ticket!==token)return;
      data=result;
      cfg.span=Math.max(1,Math.min(cfg.span,data.dates.length-1));
      const last=result.groups.map(g=>g.last).sort().at(-1);
      if(last && !cfg.day && last<result.dates.at(-1)) cfg.day=last;
      root.innerHTML='<div class="lab-title"><div><h2>Market performance</h2><span id="perf-source"></span></div><div class="lab-spacer"></div>'+
        '<label title="Compare the same rolling return rank with 5 or 21 trading sessions earlier">Rank Δ <select id="perf-lag"><option value="5">1W</option><option value="21">1M</option></select></label>'+
        tabs('mode',{bars:'Bars',table:'Table',matrix:'Matrix',tracker:'Tracker'},cfg.mode)+button('perf-rotate','Rotation')+button('perf-charts','Open charts','btn-primary')+'</div>'+
        '<div class="m-families">'+['major','Broad','Sector','Theme','ind','ref','idx'].map(k=>'<button data-family="'+k+'" class="'+(cfg.group===k?'active':'')+'">'+types[k]+'</button>').join('')+familyHint()+
        '<span class="lab-spacer"></span>'+button('perf-favs','&#9733; Pinned',cfg.only?'on':'','Pinned series in this group')+
        '<button id="perf-adr" class="btn btn-sm adr-filter">ADR %</button><input type="search" placeholder="Find name or ticker" value="'+esc(cfg.q)+'" id="perf-find"></div>'+
        '<div class="lab-tools m-period"><div class="seg">'+spans.map((n,i)=>'<button data-window="'+n+'">'+shortDates[i]+'</button>').join('')+'</div>'+
        '<label><input type="number" id="perf-span" min="1" max="'+(data.dates.length-1)+'" value="'+cfg.span+'"> sessions</label>'+
        '<span class="lab-spacer"></span>'+tabs('measure',{return:'Price return',relative:'vs '+data.reference.name},cfg.rank)+
        '<label>From <input type="date" id="perf-start"></label><label>To <input type="date" id="perf-end"></label></div>'+
        '<div class="market-main"><div class="market-left"><div class="market-summary" id="perf-stats"></div><div class="rank-guide" id="market-guide" hidden>'+esc(marketRules)+'</div><div id="bar-tools"><div id="focus-line" hidden></div><label>Color by <select id="perf-colors"><option value="series">Series</option><option value="sign">Gain / loss</option></select></label></div><div id="market-viz" tabindex="0" aria-label="Market groups"></div>'+
        '<div class="m-time">'+button('perf-play',paused)+button('perf-left','&larr;','','One session earlier')+
        '<input aria-label="End session" id="perf-slider" type="range">'+button('perf-right','&rarr;','','One session later')+button('perf-last','Latest')+'</div></div><aside id="market-detail" tabindex="0" aria-label="Constituents"></aside></div>';
      host.adrFilter.bind($('perf-adr'),()=>{
        stop();components.clear();
        if(cfg.mode==='tracker')tracker.refilter();
        draw();
      });
      $('perf-lag').value=cfg.rankLag;
      $('perf-lag').onchange=e=>{cfg.rankLag=+e.target.value;save();draw();e.target.blur();};
      $('perf-colors').value=cfg.colors;
      $('perf-colors').onchange=e=>{cfg.colors=e.target.value;draw();e.target.blur();};
      $('perf-find').oninput=e=>{cfg.q=e.target.value;active='';if(cfg.mode==='matrix')$('market-viz').scrollTop=0;draw();};
      $('perf-slider').onkeydown=e=>{if(e.key==='Escape'&&locked){e.preventDefault();clearFocus();}};
      $('perf-slider').oninput=e=>{stop();move(+e.target.value);};
      $('perf-span').onchange=e=>setSpan(+e.target.value);
      $('perf-end').onchange=e=>{if(e.target.value) {stop(); move(indexFor(e.target.value));}};
      $('perf-start').onchange=e=>{if(e.target.value)setSpan(endIndex()-indexFor(e.target.value));};
      draw();
    }catch(e){if(ticket===token)root.innerHTML='<div class="lab-empty">'+esc(e.message)+'</div>';}
  }
  function indexFor(d){
    if(!d)return data.dates.length-1;
    const idx=data.dates.findLastIndex(day=>day<=d);
    return Math.max(0,idx);
  }
  const endIndex=()=>Math.max(cfg.span,indexFor(cfg.day));
  function move(i){
    cfg.day=data.dates[Math.max(cfg.span,Math.min(i,data.dates.length-1))];
    draw();
  }
  function setSpan(n){
    stop();
    cfg.span=Math.min(data.dates.length-1,Math.max(1,Math.floor(n||1)));
    move(endIndex());
  }
  function draw(){
    const days=data.dates, j=endIndex(), i=j-cfg.span;
    const bench=spanPct(data.reference,i,j), relative=cfg.rank==='relative';
    $('perf-start').min=days[0];$('perf-start').max=days[j-1];$('perf-start').value=days[i];
    $('perf-end').min=days[cfg.span];$('perf-end').max=days.at(-1);$('perf-end').value=days[j];
    $('perf-span').value=cfg.span;
    Object.assign($('perf-slider'),{min:cfg.span,max:days.length-1,value:j});
    $('perf-left').disabled=j===cfg.span;
    $('perf-right').disabled=$('perf-last').disabled=j===days.length-1;
    root.querySelectorAll('[data-window]').forEach(b=>b.classList.toggle('on',+b.dataset.window===cfg.span));
    root.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('on',b.dataset.mode===cfg.mode));
    root.querySelectorAll('[data-measure]').forEach(b=>b.classList.toggle('on',b.dataset.measure===cfg.rank));
    $('perf-favs').classList.toggle('on',cfg.only);
    const isMatrix=cfg.mode==='matrix', tracking=cfg.mode==='tracker';
    root.classList.toggle('tracker-mode',tracking);
    if(tracking){
      root.classList.remove('matrix-mode');
      matrix.hide();
      clearTimeout(memberTimer);
      $('perf-find').placeholder='Find group or stock';
      $('perf-find').title='Search groups or symbols. Clear to restore all members.';
      tracker.render(data,cfg,active);
      save();
      return;
    }
    tracker.hide();
    $('market-guide').textContent=marketRules+(isMatrix?
      ' Matrix uses current members, even in replay. Up / priced counts positive price returns among stocks with both closes. Gray dashes mean missing data. The color scale stretches with each column’s window. The legend applies to the selected window. Click +N for hidden stocks. Full charts open through the latest available date.':'');
    root.classList.toggle('matrix-mode',isMatrix);
    $('perf-find').placeholder=isMatrix?'Find group or stock':'Find name or ticker';
    $('perf-find').title=isMatrix?'Enter a full ticker to follow it across tabs. Clear to see every group.':'';
    const list=data.groups.filter(g=>(!cfg.only || cfg.favorites.includes(g.tv)) && (isMatrix || (g.name+' '+(g.link||'')).toLowerCase().includes(cfg.q.toLowerCase().trim())));
    Leadership.markets(data.groups,data.reference,j,cfg.span,spanPct,cfg.rankLag);
    for(const g of list){
      g.ret=spanPct(g,i,j);
      g.diff=g.ret==null||bench==null?null:g.ret-bench;
      g.period=relative?g.diff:g.ret;
      g.close=g.values[j];
      spans.forEach(n=>{
        const v=spanPct(g,j-n,j),b=spanPct(data.reference,j-n,j);
        g['s'+n]=!relative?v:v!=null&&b!=null?v-b:null;
      });
    }
    const k=cfg.mode==='bars'?'period':cfg.sort,dir=cfg.mode==='bars'?-1:cfg.dir;
    sorted=isMatrix?list.sort(MarketMatrix.compare(cfg.matrixSort)):list.sort((a,b)=>a[k]==null||b[k]==null?(a[k]==null)-(b[k]==null):dir*(typeof a[k]==='string'?a[k].localeCompare(b[k]):a[k]-b[k]));
    const valid=sorted.filter(g=>g.period!=null);
    if(!sorted.some(g=>g.tv===active))active=sorted[0]?.tv||'';
    $('perf-source').textContent=types[cfg.group]+' ('+data.groups.length+') / '+days[i]+' to '+days[j]+' / '+cfg.span+' trading sessions';
    if(context().meta.market==='us'){
      const source=$('perf-source'), major=context().meta.major_only;
      const hint={Theme:'Curated · equal weight',Sector:'Equal weight',ind:'Equal weight',Broad:'Index prices · screened members',idx:'Equal weight'};
      source.append(' / '+(hint[cfg.group]||'Indices and equal-weight baskets'));
      if(major)source.append(' · Major stocks shown');
      else if(cfg.group!=='idx'){
        const label=document.createElement('span');
        label.className='caution-cap';
        label.textContent='Under $1B';
        source.append(' · ≥ $500M · ',label);
      }
      source.append(' · List '+context().meta.asof);
      source.title='Nasdaq and NYSE common shares above $10. Orange marks $500M to under $1B. Major stocks filters members and preserves the full group chart.';
    }else if(context().meta.major_only){
      $('perf-source').append(' · Major stocks ≥ ₹5,000 Cr');
      $('perf-source').title='Only priced members with a known market cap of ₹5,000 Cr or higher. Group prices and RS ranks stay unchanged.';
    }else if(cfg.group==='ind' && context().meta.industry_day){
      const source=$('perf-source');
      source.append(' / Equal weight · ≥ ₹1,000 Cr · ');
      const label=document.createElement('span');
      label.className='caution-cap';
      label.textContent='Under ₹5,000 Cr';
      source.append(label,' · List '+context().meta.industry_day);
      source.title='NSE and BSE common stocks. Current members are used across all dates. Orange marks ₹1,000 Cr to under ₹5,000 Cr.';
    }else $('perf-source').removeAttribute('title');
    if(isMatrix){
      clearTimeout(memberTimer);
      $('market-detail').replaceChildren();
      matrix.render(cfg,sorted,data.reference.name,bench,days[i],days[j]);
      save();
      return;
    }
    matrix.hide();
    $('perf-stats').innerHTML='<span>'+esc(data.reference.name)+' <b class="'+hue(bench)+'">'+signed(bench)+'</b></span>'+
      '<span><b class="up">'+valid.filter(g=>g.ret>0).length+'</b> rising</span><span><b class="dn">'+valid.filter(g=>g.ret<0).length+'</b> falling</span>'+
      '<span><b>'+valid.filter(g=>g.diff>0.000001).length+'</b> outperforming</span><span class="lab-spacer"></span><span>'+valid.length+' / '+sorted.length+' with data</span>';
    $('perf-stats').insertAdjacentHTML('beforeend','<button class="lead-help" id="market-rules" title="'+esc(marketRules)+'">Rank guide</button>');
    $('perf-charts').disabled=!sorted.length;
    const viz=$('market-viz');
    if(!sorted.some(g=>g.tv===locked))locked='';
    if(locked)active=locked;
    if(!sorted.some(g=>g.tv===hover))hover='';
    const oldBox=focused()&&lastDay!==days[j]?viz.querySelector('.p-col.selected i')?.getBoundingClientRect():null;
    const animateRanks=lastDay && lastDay!==days[j];
    lastDay=days[j];
    if(!sorted.length)viz.innerHTML='<div class="lab-empty">No series in this view. Clear search or turn off Pinned.</div>';
    else if(cfg.mode==='table')viz.innerHTML=table(relative);
    else {
      // Move each visible series from its previous rank, keeping identity on re-sort.
      const motion=!focused()&&animateRanks&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const old=motion?new Map([...viz.querySelectorAll('.p-col')].map(el=>[el.dataset.series,el.getBoundingClientRect().left])):null;
      viz.innerHTML=bars(valid,relative);
      if(old?.size){
        const clip=viz.getBoundingClientRect();
        for(const el of viz.querySelectorAll('.p-col')){
          const box=el.getBoundingClientRect(),dx=old.get(el.dataset.series)-box.left;
          if(dx && box.right>clip.left && box.left<clip.right)
            el.animate([{translate:dx+'px'},{translate:'0px'}],{duration:190,easing:'ease-out'});
        }
      }
    }
    highlight();
    if(cfg.mode==='table' && document.activeElement!==$('perf-find'))viz.querySelector('tr.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(focused())follow(viz,oldBox);
    save();
  }
  function bars(valid,relative){
    if(!valid.length)return '<div class="lab-empty">No common endpoints for this period. Shorten the window or choose a more recent date.</div>';
    const values=valid.map(g=>g.period),lo=Math.min(...values,0),hi=Math.max(...values,0);
    const raw=Math.max((hi-lo)/6,.01),power=10**Math.floor(Math.log10(raw));
    const step=[1,2,2.5,5,10].map(x=>x*power).find(x=>x>=raw);
    const top=(Math.ceil(hi/step)+.7)*step, bottom=(Math.floor(lo/step)-.7)*step;
    const y=v=>100*(top-v)/(top-bottom), zero=y(0), unit=relative?' pp':'%';
    let lines='';
    for(let n=Math.ceil(bottom/step);n<=Math.floor(top/step);n++){
      lines+='<div class="p-grid '+(n===0?'zero':'')+'" style="top:'+y(n*step)+'%"><span>'+Number((n*step).toFixed(3))+unit+'</span></div>';
    }
    return '<div class="bar-space'+(valid.length>12&&valid.length<=16?' compact':'')+'" style="--num:'+valid.length+'"><div class="p-field">'+lines+
      valid.map(g=>{
        const v=g.period,h=Math.abs(y(v)-zero),base=Math.min(y(v),zero);
        const color=cfg.colors==='series'?' style="--bar:'+ink(g)+';color:color-mix(in srgb,'+ink(g)+' 78%,#0e2138)"':'';
        return '<button data-series="'+esc(g.tv)+'"'+color+' class="p-col '+(active===g.tv?'selected ':'')+(v>=0?'gain':'loss')+'" title="'+esc(g.name)+' / '+signed(v,unit)+' · '+rankLabel(g)+' vs '+cfg.rankLag+' sessions ago">'+
          '<i style="top:'+base+'%;height:'+h+'%"></i><b style="top:'+y(v)+'%">'+signed(v,unit)+'</b>'+
          '<span>'+esc(shortName(g))+badge(g,true)+'</span></button>';
      }).join('')+'</div></div>';
  }
  function table(relative){
    const cols=[['name','Series'],['close','Close'],['period',cfg.span+' sessions'],...spans.map((n,i)=>['s'+n,shortDates[i]])];
    return '<table class="matrix perf-table"><thead><tr>'+cols.map(([k,name])=>'<th data-order="'+k+'" class="'+(k===cfg.sort?'sorted':'')+'">'+name+(k===cfg.sort?(cfg.dir===1?' &uarr;':' &darr;'):'')+'</th>').join('')+'</tr></thead><tbody>'+
      sorted.map(g=>'<tr data-series="'+esc(g.tv)+'" class="'+(active===g.tv?'selected':'')+'"><td><b>'+dot(g)+esc(g.name)+'</b><small title="'+esc(marketRules)+'">'+rankLabel(g)+' '+badge(g)+' '+esc(g.link||'Equal weight')+'</small></td><td>'+fmt(g.close)+'</td>'+
      cols.slice(2).map(([k])=>'<td class="'+hue(g[k])+'" style="background-color:'+(g[k]==null?'transparent':g[k]>0?'rgba(6,161,126,'+Math.min(.2,g[k]/90)+')':'rgba(213,41,78,'+Math.min(.18,-g[k]/90)+')')+'">'+signed(g[k],relative?' pp':'%')+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function spark(g,end){
    const start=end-cfg.span;
    const points=g.values.slice(start,end+1).map((v,i)=>[i,v]).filter(p=>p[1]!=null);
    if(points.length<2 || g.period==null)return '<div class="lab-empty">Missing price at a selected endpoint.</div>';
    const vals=points.map(p=>p[1]),lo=Math.min(...vals),hi=Math.max(...vals);
    const y=v=>104-94*(v-lo)/(hi-lo||1);
    const path=points.map(([i,v],k)=>(k?'L':'M')+(i*300/cfg.span).toFixed(2)+' '+y(v).toFixed(2)).join('');
    return '<svg viewBox="0 0 300 116" class="spark '+hue(g.ret)+'" aria-label="Closing prices for the selected interval"><path d="'+path+'L300 115H0Z" fill="currentColor" opacity=".07"/>'+
      '<path d="M0 '+y(vals[0])+'h300" stroke="#889cb1" stroke-dasharray="3 4"/><path d="'+path+'" stroke="currentColor" stroke-width="2" fill="none"/></svg>';
  }
  let memberTv='', ownerTv='', memberTimer, order='value', direction=-1, memberRank=StockRS.initial;
  const windows=new Map();
  function selectRow(row, focus=true){
    if(!row)return;
    const box=$('market-detail');
    box.querySelector('.member-selected')?.classList.remove('member-selected');
    memberTv=row.dataset.member;
    row.classList.add('member-selected');
    if(focus)box.focus({preventScroll:true});
    row.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function detail(g,j){
    const side=$('market-detail');
    clearTimeout(memberTimer);

    if(!g){side.innerHTML='';return;}
    const previous=ownerTv===g.tv && $('member-grid')?.querySelector('table');
    const oldScroll=previous?$('member-grid').scrollTop:0;
    if(ownerTv!==g.tv){ownerTv=g.tv;memberTv='';side.scrollTop=0;}
    const i=j-cfg.span, start=data.dates[i], end=data.dates[j], relative=cfg.rank==='relative';
    const unit=relative?' pp':'%', bench=spanPct(data.reference,i,j);
    side.innerHTML='<div class="m-sheet"><div class="m-kicker">'+esc(g.kind || (g.g==='idx'?'My IDX':'Industry'))+' &nbsp; / &nbsp; '+tvLink(g)+
      StockRS.picker('member-rank',memberRank)+'<button id="pin-series" title="Toggle pinned" aria-label="Pin series">'+(cfg.favorites.includes(g.tv)?'&#9733;':'&#9734;')+'</button></div>'+
      '<h2>'+dot(g)+esc(g.name)+'</h2><div class="m-price">'+fmt(g.values[j])+' <strong class="'+hue(g.period)+'">'+signed(g.period,unit)+'</strong></div>'+
      '<div class="m-dates">'+start+' &rarr; '+end+'<span>'+cfg.span+' sessions</span></div>'+
      '<div class="m-roster"><b>Members ('+g.n+')</b><span id="member-count">'+fraction(g.covered,g.n)+' local</span></div>'+
      '<div id="member-grid" aria-label="Current members"><div class="m-caption" role="status">Loading returns…</div></div>'+
      '<div class="m-actions">'+button('local-members','Local charts')+button('all-members','View all')+'</div>'+
      '<div class="m-actions">'+button('series-chart','Chart','btn-primary')+button('series-rrg','Member RRG')+button('series-scan','Setups')+'</div>'+
      spark(g,j)+'<div class="m-spread">vs '+esc(data.reference.name)+' <b class="'+hue(g.diff)+'">'+signed(g.diff,' pp')+'</b></div>'+
      '<p class="m-caption">'+esc(g.source||'User list')+(g.checked?' / checked '+esc(g.checked):'')+'. Current membership and RS. Price history ends '+esc(g.last)+'.</p></div>';
    $('local-members').disabled=$('series-rrg').disabled=$('series-scan').disabled=!g.covered;
    const grid=$('member-grid'),ticket=token;
    if(!g.n){grid.textContent='No constituents in this group.';return;}
    if(previous){
      previous.inert=true;
      grid.replaceChildren(previous);
      grid.scrollTop=oldScroll;
      $('member-count').textContent='Updating returns…';
    }
    const key=[g.tv,start,end,host.adrFilter.key].join('|');
    function paint(m){
      if(!root.contains(grid) || token!==ticket)return;
      $('local-members').disabled=!m.covered.length;
      if(!m.symbols.length){
        $('member-count').textContent='0 stocks';
        grid.textContent=host.adrFilter.active?'No stocks match these filters.':'No constituents in this group.';return;
      }
      const rows=m.symbols.map(tv=>{
        const [a,b]=m.prices[tv]||[];
        const rs=m.ranks?.[tv]?.[memberRank];
        const ret=a>0&&b>0?(b/a-1)*100:null;
        const value=relative?(ret==null||bench==null?null:ret-bench):ret;
        return {tv,name:tv.split(':').pop(),rs,value,ret,local:!!m.prices[tv]};
      });
      rows.sort((a,b)=>{
        const x=a[order],y=b[order];
        if(x==null||y==null)return (x==null)-(y==null);
        return direction*(typeof x==='string'?x.localeCompare(y):x-y);
      });
      const up=rows.filter(r=>r.ret>0).length, down=rows.filter(r=>r.ret<0).length;
      $('member-count').innerHTML='<b class="up">↑ '+up+'</b> &nbsp; <b class="dn">↓ '+down+'</b> &nbsp; '+fraction(m.covered.length,g.n)+' local';
      const cols=[['name','Stock'],['rs','RS now'],['value',relative?'vs bench':(shortDates[spans.indexOf(cfg.span)]||cfg.span+'D')]];
      grid.innerHTML='<table class="member-table"><thead><tr>'+cols.map(([k,t])=>'<th><button data-member-sort="'+k+'">'+t+(order===k?(direction===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
        rows.map(r=>'<tr data-member="'+esc(r.tv)+'"'+MarketTracker.leaderClass(r.rs)+' title="'+esc(r.tv)+(r.local?r.value==null?' · Missing window endpoint':'':' · No local chart')+'"><td>'+
        (r.local?'<button data-stock="'+esc(r.tv)+'">'+host.tradingView.link(r.tv,r.name,null,null,true)+'</button>':host.tradingView.link(r.tv,r.name))+'</td><td>'+(r.rs??'—')+'</td><td class="'+hue(r.value)+'">'+(r.value==null?'—':signed(r.value,unit))+'</td></tr>').join('')+'</tbody></table>';
      grid.scrollTop=0;
      if(rows.some(r=>r.value==null))grid.insertAdjacentHTML('afterbegin','<div class="m-caption">— '+(g.covered?'Missing start or end price':'No local prices')+'</div>');
      grid.querySelector('thead').onclick=e=>{
        const k=e.target.closest('button')?.dataset.memberSort;
        if(!k)return;
        direction=k===order?-direction:k==='name'?1:-1;order=k;
        side.focus({preventScroll:true});paint(m);
      };
      if(memberTv)selectRow([...grid.querySelectorAll('[data-member]')].find(r=>r.dataset.member===memberTv),false);
      else if(document.activeElement===side)selectRow(grid.querySelector('[data-member]'),false);
    }
    function request(){
      let job=windows.get(key);
      if(!job){
        job=chartRequest('/api/components?'+new URLSearchParams({tv:g.tv,start,end,...host.adrFilter.params}))
          .then(res=>{if(!res.ok)throw Error();return res.json();});
        if(windows.size>=40)windows.delete(windows.keys().next().value);
        windows.set(key,job);
      }
      job.then(paint).catch(()=>{
        if(windows.get(key)===job)windows.delete(key);
        if(grid.isConnected)grid.innerHTML='Could not load returns. '+button('member-retry','Retry');
      });
    }
    $('member-rank').onchange=e=>{
      memberRank=+e.target.value;
      e.target.blur();
      stop();
      request();
    };
    if(windows.has(key))request();
    else memberTimer=setTimeout(request,hover?125:35);
  }
  async function members(g){
    if(host.adrFilter.active){
      const j=endIndex(), query=new URLSearchParams({tv:g.tv,start:data.dates[j-cfg.span],end:data.dates[j],...host.adrFilter.params});
      const r=await chartRequest('/api/components?'+query);
      if(!r.ok)throw Error('Unavailable components');
      return r.json();
    }
    if(!components.has(g.tv))components.set(g.tv,(async()=>{
      const r=await chartRequest('/api/components?tv='+encodeURIComponent(g.tv));
      if(!r.ok)throw Error('Unavailable components');
      return r.json();
    })().catch(err=>{components.delete(g.tv);throw err;}));
    return components.get(g.tv);
  }
  const chartRows=(syms,focus,title)=>charts(syms.map(tv=>({tv})),focus,title);
  function roster(g,m){
    const have=new Set(m.covered);
    modal.innerHTML='<div class="study-head"><div><h2>'+esc(g.name)+'</h2><span>'+fraction(m.covered.length,m.symbols.length)+' local'+' / '+esc(m.source)+'</span></div><div class="lab-spacer"></div>'+button('p-close','Close <kbd>Esc</kbd>')+'</div>'+
      '<div class="lab-tools"><input type="search" placeholder="Find component" id="m-find"><span class="lab-spacer"></span>'+button('m-export','Export tickers')+button('m-view','Local charts','btn-primary')+'</div><div id="m-members"></div>';
    modal.classList.add('roster');
    modal.showModal();
    const paint=()=>{$('m-members').innerHTML=m.symbols.filter(t=>t.toLowerCase().includes($('m-find').value.trim().toLowerCase())).map(t=>'<button data-stock="'+esc(t)+'" '+(have.has(t)?'':'disabled')+'>'+esc(t.replace(/^OTHER:/,''))+'<small>'+(have.has(t)?'Chart':t.startsWith('OTHER:')?'Other listing':'No local data')+'</small></button>').join('');};
    $('m-find').oninput=paint;paint();
    $('m-view').disabled=!have.size;
    $('m-export').onclick=()=>downloadTxt('Members_'+g.tv.split(':')[1]+'.txt',m.symbols.filter(t=>!t.startsWith('OTHER:')).join(','));
    $('m-view').onclick=()=>{modal.close();chartRows(m.covered,null,g.name);};
    $('m-members').onclick=e=>{const b=e.target.closest('[data-stock]');if(b){modal.close();chartRows(m.covered,b.dataset.stock,g.name);}};
    $('p-close').onclick=()=>modal.close();
  }
  root.onclick=async e=>{
    const row=e.target.closest('[data-member]');
    if(row && !e.target.closest('button')){selectRow(row);return;}
    const el=e.target.closest('button,[data-series],[data-order]');
    if(!el)return;
    const d=el.dataset;
    if(el.id==='perf-play'){
      if(timer){stop();return;}
      if(endIndex()===data.dates.length-1)move(Math.max(cfg.span,endIndex()-60));
      timer=setInterval(()=>{
        if(cfg.mode==='matrix' && matrix.loading())return;
        move(endIndex()+1);
        if(endIndex()===data.dates.length-1)stop();
      },520);
      el.textContent='Pause';return;
    }
    stop();
    if(el.id==='member-retry'){detail(sorted.find(s=>s.tv===active),endIndex());return;}
    if(el.id==='market-rules'){$('market-guide').hidden=!$('market-guide').hidden;return;}
    if(el.id==='clear-focus'){clearFocus();return;}
    if(d.family){
      // Only a known stock follows the user across families.
      const keep=['tracker','matrix'].includes(cfg.mode) && stockQuery(cfg.q);
      changeFamily(d.family,keep?cfg.q:'');return;
    }
    if(d.window){setSpan(+d.window);return;}
    if(d.mode){
      hover='';
      if(d.mode==='tracker' && cfg.mode!=='tracker')active=locked||'';
      if(d.mode==='matrix'||d.mode==='tracker')locked='';
      cfg.mode=d.mode;draw();return;
    }
    if(d.measure){cfg.rank=d.measure;draw();return;}
    if(d.order){cfg.dir=cfg.sort===d.order?-cfg.dir:d.order==='name'?1:-1;cfg.sort=d.order;draw();return;}
    if(d.series){
      active=d.series;hover='';
      $('market-viz').focus({preventScroll:true});
      locked=locked===active?'':active;
      if(cfg.mode==='table'){
        $('market-viz').querySelector('tr.selected')?.classList.remove('selected');
        el.classList.add('selected');
      }
      highlight();
      return;
    }
    const g=sorted.find(s=>s.tv===active);
    switch(el.id){
      case 'perf-left': move(endIndex()-1);break;
      case 'perf-right': move(endIndex()+1);break;
      case 'perf-last':move(data.dates.length-1);break;
      case 'perf-charts':if(cfg.mode==='tracker')return tracker.open();chartRows((cfg.mode==='matrix'?matrix.visible():sorted).map(s=>s.tv),null,types[cfg.group]);break;
      case 'perf-rotate':host.rotation(cfg.group);break;
      case 'perf-favs':cfg.only=!cfg.only;draw();break;
      case 'pin-series':cfg.favorites=cfg.favorites.includes(active)?cfg.favorites.filter(t=>t!==active):[...cfg.favorites,active];draw();break;
      case 'series-chart':chartRows(sorted.map(s=>s.tv),active,g.name);break;
      case 'series-rrg':host.openParentInRrg(g.tv);break;
      case 'series-scan':host.setup(g.tv);break;
      case 'all-members':roster(g,await members(g));break;
      case 'local-members':chartRows((await members(g)).covered,null,g.name);break;
      default:if(d.stock)chartRows((await members(g)).covered,d.stock,g.name);
    }
  };
  function key(e){
    if(!data || !$('perf-slider') || e.target.matches('input,select'))return false;
    if(cfg.mode==='tracker')return tracker.key(e);
    if(cfg.mode==='matrix' && matrix.key(e))return true;
    const side=$('market-detail'),viz=$('market-viz');
    const inSide=side.contains(e.target);
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      stop();
      const step=e.key==='ArrowDown'?1:-1;
      if(inSide){
        const all=[...side.querySelectorAll('[data-member]')];
        const at=all.findIndex(r=>r.dataset.member===memberTv);
        selectRow(all[at<0?(step>0?0:all.length-1):Math.max(0,Math.min(all.length-1,at+step))]);
      }else{
        const all=[...viz.querySelectorAll('[data-series]')];
        const at=all.findIndex(r=>r.dataset.series===(focused()||active));
        const row=all[Math.max(0,Math.min(all.length-1,at+step))];
        if(row){
          hover='';active=row.dataset.series;locked=cfg.mode==='bars'||locked?active:'';
          viz.focus({preventScroll:true});
          if(cfg.mode==='bars'){highlight();follow(viz,null);}
          else{
            viz.querySelector('tr.selected')?.classList.remove('selected');
            row.classList.add('selected');row.scrollIntoView({block:'nearest',inline:'nearest'});highlight();
          }
        }
      }
    }
    else if(e.key==='Enter' && e.target===viz){side.focus({preventScroll:true});selectRow(side.querySelector('.member-selected')||side.querySelector('[data-member]'));}
    else if(e.key==='Escape' && inSide)viz.focus();
    else if(e.key==='Enter' && e.target===side){
      const row=side.querySelector('.member-selected');
      if(row?.querySelector('button'))row.querySelector('button').click();
      else if(row)toast('No local chart for this member.');
    }
    else if(e.key==='Escape'&&focused()){stop();clearFocus();}
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){stop();move(endIndex()+(e.key==='ArrowLeft'?-1:1));}
    else if(e.key===' ' && e.target.tagName!=='BUTTON')$('perf-play').click();
    else return false;
    e.preventDefault();return true;
  }

  const matchCharts=MarketMatrix.chartStrip();
  let pocketView='charts';
  async function strength(rows,scope,label,options={}){
    const id=++pocketSeq;
    matchCharts.clear();
    modal.classList.remove('roster');
    modal.innerHTML='<div class="lab-empty">Calculating pass rates...</div>';
    if(!modal.open)modal.showModal();
    const symbols=rows.map(r=>r.tv);
    try{
      const resp=await chartRequest('/api/pockets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...scope,symbols,compare:options.compare})});
      if(!resp.ok)throw Error('Unable to load groups');
      const result=await resp.json();
      if(!modal.open||id!==pocketSeq)return;
      if(!Array.isArray(result.dates) || Object.values(result.groups).some(list=>list.some(g=>!Number.isInteger(g.total)))){
        const launcher='Chartview.bat';
        modal.innerHTML='<div class="study-head"><h2>Restart Chartview to update Strength</h2><span class="lab-spacer"></span>'+button('p-close','Close')+'</div>'+
          '<div class="lab-empty">The running server has an older version of the scanner. Close its terminal, reopen '+launcher+' and refresh this tab with Ctrl + F5. Coverage and history need the updated server.</div>';
        $('p-close').onclick=()=>modal.close();
        return;
      }
      const groups=result.groups,base=result.n?result.hits/result.n:0;
      groups.theme=groups.ref.filter(g=>g.category==='Theme');
      if(context().meta.market==='us')groups.ref=groups.ref.filter(g=>g.category==='Broad');
      pane=options.pane||(groups.sector.length?'sector':'industry');
      pick=options.pick||'';
      let order=options.order||'rate',dir=options.dir||-1,list=[],visible=[],filter=options.filter||'all';
      let tf=options.tf||context().setupMiniTf||'W';
      const comparison=result.previous?'Compared with '+result.previous+' using today’s groups and scope.':scope.setup?'No comparable earlier scan yet.':'For movement use Setups without a text search.';
      modal.innerHTML='<div class="study-head"><div><h2>Pockets of strength</h2><span>'+esc(label)+' / '+esc(result.asof||'')+(scope.stage && scope.stage!=='all'?' · '+esc(scope.stage):'')+' / '+result.hits+' passed of '+result.n+' screened &nbsp; / &nbsp; '+pc(result.hits,result.n)+' overall</span></div><div class="lab-spacer"></div>'+
        '<button class="lead-help" id="p-help">How to read</button>'+button('p-close','Close <kbd>Esc</kbd>')+'</div><div class="lab-tools">'+
        tabs('pocket',{sector:'Sectors',industry:'Industries',theme:'Themes',ref:'Indices',idx:'My IDX'},pane)+
        '<label>Min screened <input type="number" id="p-min" min="1" value="'+(result.n>150?5:1)+'"></label><label id="p-est-label" title="For unclassified stocks, estimate using their industry if at least 3 labeled peers have a 60% majority."><input id="p-est" type="checkbox"> Infer gaps</label><label><input id="p-zero" type="checkbox"> Show zero</label><span class="lab-spacer"></span>'+button('p-txt','Save TXT')+button('p-csv','Save CSV')+button('p-grid','Open matches','btn-primary')+'</div>'+
        '<div class="p-signals"><div id="p-chips"></div><span class="lab-spacer"></span>'+
        tabs('pview',{table:'Table',charts:'Mini charts'},pocketView)+
        '<div id="p-timeframe">'+tabs('pframe',{D:'D',W:'W',M:'M'},tf)+'</div>'+
        (result.previous?'<label>Compare with <select id="p-compare">'+result.dates.map(day=>'<option '+(day===result.previous?'selected':'')+'>'+esc(day)+'</option>').join('')+'</select></label>':'')+'</div>'+
        '<div class="rank-guide" id="p-guide" hidden><b>Within group</b> = passed ÷ screened in that group. Orange hit counts mean less than half screened. <b>Of known</b> = confirmed matches ÷ all known members, including those outside the screen. <b>Hit share</b> = passed ÷ all matches. <b>Edge</b> is the gap in percentage points (pp).<br>'+
        '<em class="lead-tag leader">Leader</em> At least 10 screened, 5 hits, 1.5× overall and 5 pp above it. <em class="lead-tag entry">New top 5</em> Climbed from below fifth.<br><em class="lead-tag rising">Emerging</em> Same 5+ stocks, 3+ hits now, at least 2 net additions, up 5 pp or more and improving at least 3 pp faster than the scan. Within-group rate at least 80% of overall.<br>'+
        'A small sample can exaggerate a move. Fewer setups can also mean stocks have broken out. Check price performance and Rotation. Ranks require at least 5 screened and respect Min screened. Ties share rank. Change uses the same members on both dates. Rank moves require 80% group coverage. A dash means no comparable reading. Membership can overlap.</div>'+
        '<div class="p-layout"><div class="table-scroll"><table class="matrix p-table"><thead id="p-head"></thead><tbody id="p-rows"></tbody></table></div>'+
        '<aside id="p-side"></aside></div><div class="lab-foot" id="p-foot"></div>';
      $('p-help').onclick=()=>{$('p-guide').hidden=!$('p-guide').hidden;};
      if(options.compare){
        $('p-est').checked=options.infer;$('p-zero').checked=options.zero;$('p-min').value=options.min;
      }
      if($('p-compare'))$('p-compare').onchange=e=>strength(rows,scope,label,{
        compare:e.target.value,pane,pick,filter,order,dir,tf,infer:$('p-est').checked,zero:$('p-zero').checked,min:$('p-min').value
      });
      const identity=g=>g.tv||g.name;
      const get=()=>list.find(g=>identity(g)===pick);
      const open=tv=>{
        const g=get();if(!g)return;
        const set=new Set(g.hits);
        modal.close();charts(rows.filter(r=>set.has(r.tv)),tv,g.name+' / Matches');
      };
      function select(){
        const g=get();
        matchCharts.clear();
        const mini=pocketView==='charts';
        modal.classList.toggle('p-charts',mini);
        $('p-timeframe').hidden=!mini;
        modal.querySelectorAll('[data-pview]').forEach(b=>b.classList.toggle('on',b.dataset.pview===pocketView));
        modal.querySelectorAll('[data-pframe]').forEach(b=>b.classList.toggle('on',b.dataset.pframe===tf));
        $('p-grid').disabled=$('p-txt').disabled=!g?.hits.length;
        const side=$('p-side');
        if(!g){side.innerHTML='';return;}
        const coverage=pane==='sector'||pane==='industry'?'classified stocks':'listed members';
        const movement=g.change==null?'': '<p>'+esc(result.previous)+' → now<br><b>'+pc(g.prior,g.common)+' → '+pc(g.current,g.common)+'</b> &nbsp; '+signed(100*g.change,' pp')+
          '<br>Same '+g.common+' stocks · '+g.prior+' → '+g.current+' hits'+
          (g.was!=null&&g.rank!=null?'<br>Rank #'+g.was+' → #'+g.rank:'')+'</p>';
        const cover='<div class="p-cover">'+(g.n<10?'<b class="thin-coverage">Small sample · fewer than 10 screened</b><br>':'')+(g.n*2<g.total?'<b class="thin-coverage">Low coverage</b><br>':'')+fraction(g.n,g.total)+' '+coverage+' screened.'+
          (g.n<g.total?'<br>Confirmed matches cover '+pc(g.matches,g.total)+' of the known group. '+(g.total-g.n)+' outside this screen.':'')+'</div>'+
          movement;
        const summary=g.matches+' of '+g.n+' screened passed'+(base?' · '+(g.rate/base).toFixed(2)+'× overall':'');
        if(mini){
          side.innerHTML='<div class="p-chart-head"><div><h3>'+esc(g.name)+'</h3><strong>'+pc(g.matches,g.n)+'</strong></div>'+
            '<details><summary>'+summary+(g.n<10?' · Small sample':g.n*2<g.total?' · Low coverage':'')+'</summary>'+cover+'</details>'+
            '<div><span>Matching stocks · '+({D:'Daily',W:'Weekly',M:'Monthly'})[tf]+'</span><button class="trace-key" data-mini-avwap title="Toggle the AVWAP line on mini charts. Percentages show the distance from AVWAP.">% vs AVWAP</button></div></div>'+
            '<div class="p-chart-grid">'+(g.hits.map(t=>'<button data-match="'+esc(t)+'"><span>'+host.stockLabel(t,t.split(':').pop())+'</span>'+
              '<b data-distance>—</b><i class="cv-trace" data-trace="'+esc(t)+'"></i></button>').join('')||'<p>No matches in this group.</p>')+'</div>';
          matchCharts.show(side,tf,result.asof);
        }else{
          side.innerHTML='<h3>'+esc(g.name)+'</h3>'+badge(g)+'<strong>'+pc(g.matches,g.n)+'</strong><p>'+summary+'</p>'+cover+
            '<div class="eyebrow">Matching stocks</div><div class="m-preview">'+g.hits.map(t=>'<button data-match="'+esc(t)+'">'+host.stockLabel(t,t.split(':')[1])+'</button>').join('')+'</div>';
        }
        side.scrollTop=0;
      }
      function paint(){
        modal.querySelectorAll('[data-pocket]').forEach(b=>b.classList.toggle('on',b.dataset.pocket===pane));
        const estimate=pane==='sector' && $('p-est').checked;
        list=groups[estimate?'expanded':pane];
        $('p-est-label').hidden=pane!=='sector'||!result.estimates;
        const min=Math.max(1,+$('p-min').value);
        Leadership.pockets(list,base,min,result.baseline_change);
        for(const g of list){
          g.share=g.matches/result.hits||0;
          g.roster=g.matches/g.total||0;
          g.lift=g.rate-base;
        }
        const eligible=list.filter(g=>g.n>=min && (g.matches || $('p-zero').checked));
        const chips={all:'All',leader:'Leaders',rising:'Emerging',entry:'New top 5'};
        $('p-chips').innerHTML=Object.entries(chips).map(([k,name])=>
          '<button class="lead-tag '+k+'" data-signal="'+k+'" aria-pressed="'+(filter===k)+'">'+name+' &nbsp;'+
          (k==='all'?eligible.length:eligible.filter(g=>g[k]).length)+'</button>').join('');
        visible=eligible.filter(g=>filter==='all'||g[filter])
          .sort((a,b)=>a[order]==null||b[order]==null?(a[order]==null)-(b[order]==null):
            (order==='name'?a.name.localeCompare(b.name):a[order]-b[order])*dir || b.matches-a.matches || b.n-a.n);
        if(!visible.some(g=>identity(g)===pick))pick=visible.length?identity(visible[0]):'';
        const cols=[['name','Group'],['rank',result.previous?'Then → now':'Rank'],['rate','Within'],['matches','Hits / scan'],['roster','Of known']];
        if(result.previous)cols.push(['change','Change']);
        cols.push(['lift','Edge'],['share','Hit share']);
        $('p-head').innerHTML='<tr>'+cols.map(([k,name])=>'<th data-by="'+k+'">'+name+(k===order?(dir>0?' &uarr;':' &darr;'):'')+'</th>').join('')+'</tr>';
        $('p-rows').innerHTML=visible.map(g=>'<tr class="'+(pick===identity(g)?'selected':'')+'" data-pickgroup="'+esc(identity(g))+'"><td>'+
          esc(g.name)+' '+badge(g)+'</td><td class="p-rank">'+(result.previous?(g.was??'—')+' → ':'')+'<b>'+(g.rank??'—')+'</b></td><td><b>'+pc(g.matches,g.n)+'</b></td><td class="'+(g.n*2<g.total?'thin-coverage':'')+'" title="'+(g.n*2<g.total?'Low coverage. Fewer than half the known members screened.':fraction(g.n,g.total)+' screened')+'">'+g.matches+' / '+g.n+'</td><td title="Confirmed matches out of all known members">'+pc(g.matches,g.total)+'</td>'+
          (result.previous?'<td class="'+hue(g.change)+'">'+(g.change==null?'—':signed(100*g.change,' pp'))+'</td>':'')+'<td class="'+hue(g.lift)+'">'+signed(g.lift*100,' pp')+'</td><td>'+pc(g.matches,result.hits)+'</td></tr>').join('')||'<tr><td colspan="'+cols.length+'">No groups meet these filters.</td></tr>';
        $('p-csv').disabled=!visible.length;
        const mapped=new Set(list.flatMap(g=>g.hits)).size;
        $('p-foot').textContent=mapped+' of '+result.hits+' matches classified. '+(estimate?result.estimates+' estimated. ':'')+comparison;
        select();
      }
      $('p-est').onchange=paint;$('p-min').oninput=paint;$('p-zero').onchange=paint;
      $('p-grid').onclick=()=>open(null);
      $('p-csv').onclick=()=>{
        const quote=value=>'"'+String(value??'').replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"';
        const pct=v=>v==null?'':(v*100).toFixed(2);
        const header=['Date','Screen','Family','Group','Signals','Prior date','Prior rank','Rank','Within %','Hits','Screened','Known','Of known %','Paired','Prior hits','Current paired hits','Change pp','Edge pp','Hit share %','Matches'];
        const lines=visible.map(g=>[result.asof,label,pane,g.name,Object.keys(signalNames).filter(k=>g[k]).map(k=>signalNames[k]).join(' / '),result.previous,g.was,g.rank,pct(g.rate),g.matches,g.n,g.total,pct(g.roster),g.common,g.prior,g.common?g.current:null,pct(g.change),pct(g.lift),pct(g.share),g.hits.join(' ')]);
        downloadTxt('Strength_'+pane+'_'+result.asof+'.csv','\ufeff'+[header,...lines].map(line=>line.map(quote).join(',')).join('\r\n'));
      };
      $('p-txt').onclick=()=>downloadTxt('Strength_'+pane+'.txt',get().hits.join(','));
      $('p-close').onclick=()=>modal.close();
      modal.onclick=e=>{
        const el=e.target.closest('[data-pocket],[data-by],[data-pickgroup],[data-match],[data-signal],[data-pview],[data-pframe]');
        if(!el)return;
        const d=el.dataset;
        if(d.pview||d.pframe){
          if(d.pview)pocketView=d.pview;
          if(d.pframe)tf=d.pframe;
          select();modal.focus({preventScroll:true});return;
        }
        if(d.match){open(d.match);return;}
        if(d.pickgroup){
          pick=d.pickgroup;modal.querySelectorAll('[data-pickgroup]').forEach(tr=>tr.classList.toggle('selected',tr===el));select();return;
        }
        if(d.signal)filter=d.signal;
        if(d.pocket){pane=d.pocket;pick='';filter='all';}
        if(d.by){dir=order===d.by?-dir:['name','rank'].includes(d.by)?1:-1;order=d.by;}
        paint();modal.focus({preventScroll:true});
      };
      paint();
      modal.focus({preventScroll:true});
    }catch(e){modal.innerHTML='<div class="lab-empty">'+esc(e.message)+' / Esc to close</div>';}
  }
  modal.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
    if(modal.classList.contains('p-charts')){
      const grid=modal.querySelector('.p-chart-grid');
      const tile=e.target.closest('[data-match]');
      if(grid && /^Arrow(Up|Down|Left|Right)$/.test(e.key) && (tile||e.key==='ArrowRight')){
        const items=[...grid.querySelectorAll('[data-match]')];
        if(!items.length)return;
        e.preventDefault();
        const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        const i=items.indexOf(tile);
        if(e.key==='ArrowLeft' && i%cols===0){modal.focus({preventScroll:true});return;}
        const next=items[i+({ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1})[e.key]];
        if(next){
          next.focus({preventScroll:true});
          next.scrollIntoView({block:'nearest'});
        }
        return;
      }
    }
    if(!['ArrowUp','ArrowDown'].includes(e.key))return;
    const selector=modal.classList.contains('roster')?'#m-members button:enabled':e.target.closest('#p-side')?'[data-match]':'[data-pickgroup]';
    const rows=[...modal.querySelectorAll(selector)];
    if(!rows.length)return;
    e.preventDefault();
    const i=rows.findIndex(r=>r.matches(':focus,.selected')),d=e.key==='ArrowUp'?-1:1;
    const row=rows[i<0?(d>0?0:rows.length-1):Math.max(0,Math.min(rows.length-1,i+d))];
    if(row.dataset.pickgroup)row.click();
    else row.focus();
    row.scrollIntoView({block:'nearest'});
  });
  modal.addEventListener('close',()=>{modal.onclick=null;matchCharts.clear();modal.classList.remove('p-charts');});
  function changeFamily(group,search){
    locked=hover=active='';
    cfg.group=group;
    cfg.only=false;
    cfg.q=search;
    fetchSeries();
  }
  function targetTracker(family,tv){
    load();
    Object.assign(cfg,{mode:'tracker',group:family,q:'',only:false,day:null});
    locked=hover='';
    active=tv;
  }
  return {show,key,strength,targetTracker,rememberTracker:tracker.remember,peers:industry=>changeFamily('ind',industry)};
};
