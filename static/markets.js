/* All calculations below use exact common trading dates and stored real closes. */
window.createMarkets = function createMarkets(host) {
  'use strict';
  const {$,esc,fmt,fpct,fraction,toast,downloadTxt,context,charts}=host;
  const root=$('tab-markets'), modal=$('pockets');
  const types={major:'Major',Broad:'Broad market',Sector:'Sectors',Theme:'Themes',ref:'All markets',idx:'My IDX',ind:'Industries'};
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
  const focused=()=>cfg.mode==='bars' && (locked||hover);
  function clearFocus(){
    locked=hover='';
    highlight();
  }
  function highlight(){
    const viz=$('market-viz'), id=focused();
    if(!viz)return;
    const g=sorted.find(s=>s.tv===(id||active));
    viz.classList.toggle('isolating',!!id);
    for(const b of viz.querySelectorAll('.p-col')){
      b.classList.toggle('selected',b.dataset.series===g?.tv);
      b.setAttribute('aria-pressed',String(b.dataset.series===locked));
    }
    const line=$('focus-line');
    $('bar-tools').hidden=cfg.mode!=='bars'||!sorted.length;
    line.hidden=false;
    if(!id)line.innerHTML='<span>Hover to isolate &nbsp; &middot; &nbsp; Click to lock &nbsp; &middot; &nbsp; &larr; &rarr; to step through sessions</span>';
    else if(g){
      const j=endIndex(), prev=spanPct(g,j-cfg.span-1,j-1);
      const ranked=sorted.filter(x=>x.period!=null);
      const before=prev==null?null:1+sorted.filter(s=>(spanPct(s,j-cfg.span-1,j-1)??-Infinity)>prev).length;
      const rank=g.period==null?null:1+ranked.filter(s=>s.period>g.period).length;
      const change=rank!=null&&before!=null?before-rank:0;
      line.innerHTML='<strong>'+dot(g)+esc(g.name)+'</strong>'+
        (rank==null?'No data for this window':'<b>Rank '+rank+' / '+ranked.length+'</b> <span class="'+hue(change)+'">'+
         (before==null?'':change===0?'Unchanged':(change>0?'&#9650; ':'&#9660; ')+Math.abs(change)+' vs prior session')+'</span>')+
        '<span class="lab-spacer"></span>'+(locked?button('clear-focus','Unlock &nbsp; Esc'):'Click to lock');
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
  const load=()=>{
    if(cfg)return;
    cfg={colors:'series',group:'major',mode:'bars',rank:'return',span:10,day:null,q:'',sort:'period',dir:-1,favorites:[],only:false};
    try{Object.assign(cfg,JSON.parse(localStorage.getItem(storeKey())||localStorage.getItem(storeKey().replace("v16_2","v16")))||{});}catch{}
  };
  function stop(){clearInterval(timer);timer=null;if($('perf-play'))$('perf-play').innerHTML=paused;}
  function show(tab){
    clearTimeout(memberTimer);windows.clear();stop();token++;hover=pointer=lastDay="";
    if(tab!=='markets')return;
    components.clear();
    load();
    fetchSeries();
  }
  async function fetchSeries(){
    const ticket=++token;
    stop();
    root.innerHTML='<div class="lab-empty">Reading local price history...</div>';
    try{
      const response=await fetch('/api/performance?group='+encodeURIComponent(cfg.group));
      if(!response.ok)throw Error('Market series unavailable');
      const result=await response.json();
      if(ticket!==token)return;
      data=result;
      cfg.span=Math.max(1,Math.min(cfg.span,data.dates.length-1));
      const last=result.groups.map(g=>g.last).sort().at(-1);
      if(last && !cfg.day && last<result.dates.at(-1)) cfg.day=last;
      root.innerHTML='<div class="lab-title"><div><h2>Market performance</h2><span id="perf-source"></span></div><div class="lab-spacer"></div>'+
        tabs('mode',{bars:'Bars',table:'Table'},cfg.mode)+button('perf-rotate','Rotation')+button('perf-charts','Open charts','btn-primary')+'</div>'+
        '<div class="m-families">'+Object.entries(types).map(([k,name])=>'<button data-family="'+k+'" class="'+(cfg.group===k?'active':'')+'">'+name+'</button>').join('')+
        '<span class="lab-spacer"></span>'+button('perf-favs','&#9733; Pinned',cfg.only?'on':'','Pinned series in this group')+
        '<input type="search" placeholder="Find name or ticker" value="'+esc(cfg.q)+'" id="perf-find"></div>'+
        '<div class="lab-tools m-period"><div class="seg">'+spans.map((n,i)=>'<button data-window="'+n+'">'+shortDates[i]+'</button>').join('')+'</div>'+
        '<label><input type="number" id="perf-span" min="1" max="'+(data.dates.length-1)+'" value="'+cfg.span+'"> sessions</label>'+
        '<span class="lab-spacer"></span>'+tabs('measure',{return:'Price return',relative:'vs '+data.reference.name},cfg.rank)+
        '<label>From <input type="date" id="perf-start"></label><label>To <input type="date" id="perf-end"></label></div>'+
        '<div class="market-main"><div class="market-left"><div class="market-summary" id="perf-stats"></div><div id="bar-tools"><div id="focus-line" hidden></div><label>Color by <select id="perf-colors"><option value="series">Series</option><option value="sign">Gain / loss</option></select></label></div><div id="market-viz" tabindex="0" aria-label="Market groups"></div>'+
        '<div class="m-time">'+button('perf-play',paused)+button('perf-left','&larr;','','One session earlier')+
        '<input aria-label="End session" id="perf-slider" type="range">'+button('perf-right','&rarr;','','One session later')+button('perf-last','Latest')+'</div></div><aside id="market-detail" tabindex="0" aria-label="Constituents"></aside></div>';
      $('perf-colors').value=cfg.colors;
      $('perf-colors').onchange=e=>{cfg.colors=e.target.value;draw();e.target.blur();};
      $('perf-find').oninput=e=>{cfg.q=e.target.value;active='';draw();};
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
    const list=data.groups.filter(g=>(!cfg.only || cfg.favorites.includes(g.tv)) && (g.name+' '+(g.link||'')).toLowerCase().includes(cfg.q.toLowerCase().trim()));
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
    sorted=list.sort((a,b)=>a[k]==null||b[k]==null?(a[k]==null)-(b[k]==null):dir*(typeof a[k]==='string'?a[k].localeCompare(b[k]):a[k]-b[k]));
    const valid=sorted.filter(g=>g.period!=null);
    if(!sorted.some(g=>g.tv===active))active=sorted[0]?.tv||'';
    $('perf-source').textContent=types[cfg.group]+' / '+days[i]+' to '+days[j]+' / '+cfg.span+' trading sessions';
    $('perf-stats').innerHTML='<span>'+esc(data.reference.name)+' <b class="'+hue(bench)+'">'+signed(bench)+'</b></span>'+
      '<span><b class="up">'+valid.filter(g=>g.ret>0).length+'</b> rising</span><span><b class="dn">'+valid.filter(g=>g.ret<0).length+'</b> falling</span>'+
      '<span><b>'+valid.filter(g=>g.diff>0.000001).length+'</b> outperforming</span><span class="lab-spacer"></span><span>'+valid.length+' / '+sorted.length+' with data</span>';
    $('perf-charts').disabled=!sorted.length;
    const viz=$('market-viz');
    if(!sorted.some(g=>g.tv===locked))locked='';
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
        return '<button data-series="'+esc(g.tv)+'"'+color+' class="p-col '+(active===g.tv?'selected ':'')+(v>=0?'gain':'loss')+'" title="'+esc(g.name)+' / '+signed(v,unit)+'">'+
          '<i style="top:'+base+'%;height:'+h+'%"></i><b style="top:'+y(v)+'%">'+signed(v,unit)+'</b>'+
          '<span>'+esc(shortName(g))+'</span></button>';
      }).join('')+'</div></div>';
  }
  function table(relative){
    const cols=[['name','Series'],['close','Close'],['period',cfg.span+' sessions'],...spans.map((n,i)=>['s'+n,shortDates[i]])];
    return '<table class="matrix perf-table"><thead><tr>'+cols.map(([k,name])=>'<th data-order="'+k+'" class="'+(k===cfg.sort?'sorted':'')+'">'+name+(k===cfg.sort?(cfg.dir===1?' &uarr;':' &darr;'):'')+'</th>').join('')+'</tr></thead><tbody>'+
      sorted.map(g=>'<tr data-series="'+esc(g.tv)+'" class="'+(active===g.tv?'selected':'')+'"><td><b>'+dot(g)+esc(g.name)+'</b><small>'+esc(g.link||'Equal weight')+'</small></td><td>'+fmt(g.close)+'</td>'+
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
  let memberTv='', ownerTv='', memberTimer, order='value', direction=-1;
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
    if(ownerTv!==g.tv){ownerTv=g.tv;memberTv='';side.scrollTop=0;}
    const i=j-cfg.span, start=data.dates[i], end=data.dates[j], relative=cfg.rank==='relative';
    const unit=relative?' pp':'%', bench=spanPct(data.reference,i,j);
    side.innerHTML='<div class="m-sheet"><div class="m-kicker">'+esc(g.kind || (g.g==='idx'?'My IDX':'Industry'))+' &nbsp; / &nbsp; '+tvLink(g)+
      '<button id="pin-series" title="Toggle pinned" aria-label="Pin series">'+(cfg.favorites.includes(g.tv)?'&#9733;':'&#9734;')+'</button></div>'+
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
    const key=[g.tv,start,end].join('|');
    function paint(m){
      if(!root.contains(grid) || token!==ticket)return;
      if(!m.symbols.length){grid.textContent='No constituents in this group.';return;}
      const rows=m.symbols.map(tv=>{
        const [a,b,rs]=m.prices[tv]||[];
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
      $('member-count').innerHTML='<b class="up">↑ '+up+'</b> &nbsp; <b class="dn">↓ '+down+'</b> &nbsp; '+fraction(g.covered,g.n)+' local';
      const cols=[['name','Stock'],['rs','RS now'],['value',relative?'vs bench':(shortDates[spans.indexOf(cfg.span)]||cfg.span+'D')]];
      grid.innerHTML='<table class="member-table"><thead><tr>'+cols.map(([k,t])=>'<th><button data-member-sort="'+k+'">'+t+(order===k?(direction===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
        rows.map(r=>'<tr data-member="'+esc(r.tv)+'" title="'+esc(r.tv)+(r.local?r.value==null?' · Missing window endpoint':'':' · No local chart')+'"><td>'+
        (r.local?'<button data-stock="'+esc(r.tv)+'">'+esc(r.name)+'</button>':esc(r.name))+'</td><td>'+(r.rs??'—')+'</td><td class="'+hue(r.value)+'">'+(r.value==null?'—':signed(r.value,unit))+'</td></tr>').join('')+'</tbody></table>';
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
        job=fetch('/api/components?'+new URLSearchParams({tv:g.tv,start,end}))
          .then(res=>{if(!res.ok)throw Error();return res.json();});
        if(windows.size>=40)windows.delete(windows.keys().next().value);
        windows.set(key,job);
      }
      job.then(paint).catch(()=>{
        if(windows.get(key)===job)windows.delete(key);
        if(grid.isConnected)grid.innerHTML='Could not load returns. '+button('member-retry','Retry');
      });
    }
    if(windows.has(key))request();
    else memberTimer=setTimeout(request,hover?125:35);
  }
  async function members(g){
    if(!components.has(g.tv))components.set(g.tv,(async()=>{
      const r=await fetch('/api/components?tv='+encodeURIComponent(g.tv));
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
      timer=setInterval(()=>{move(endIndex()+1);if(endIndex()===data.dates.length-1)stop();},520);
      el.textContent='Pause';return;
    }
    stop();
    if(el.id==='member-retry'){detail(sorted.find(s=>s.tv===active),endIndex());return;}
    if(el.id==='clear-focus'){clearFocus();return;}
    if(d.family){locked=hover='';cfg.group=d.family;cfg.only=false;cfg.q='';cfg.day=null;active='';fetchSeries();return;}
    if(d.window){setSpan(+d.window);return;}
    if(d.mode){hover='';cfg.mode=d.mode;draw();return;}
    if(d.measure){cfg.rank=d.measure;draw();return;}
    if(d.order){cfg.dir=cfg.sort===d.order?-cfg.dir:d.order==='name'?1:-1;cfg.sort=d.order;draw();return;}
    if(d.series){
      active=d.series;hover='';
      $('market-viz').focus({preventScroll:true});
      if(cfg.mode==='table'){locked='';draw();}
      else{locked=locked===active?'':active;highlight();}
      return;
    }
    const g=sorted.find(s=>s.tv===active);
    switch(el.id){
      case 'perf-left': move(endIndex()-1);break;
      case 'perf-right': move(endIndex()+1);break;
      case 'perf-last':move(data.dates.length-1);break;
      case 'perf-charts':chartRows(sorted.map(s=>s.tv),null,types[cfg.group]);break;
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
    if(!data || !$('perf-slider') || e.target.tagName==='INPUT')return false;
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
          hover='';active=row.dataset.series;locked=cfg.mode==='bars'?active:'';
          viz.focus({preventScroll:true});
          if(locked){highlight();follow(viz,null);}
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

  async function strength(rows,scope,label){
    const id=++pocketSeq;
    modal.classList.remove('roster');
    modal.innerHTML='<div class="lab-empty">Calculating pass rates...</div>';
    modal.showModal();
    const symbols=rows.map(r=>r.tv);
    try{
      const resp=await fetch('/api/pockets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...scope,symbols})});
      if(!resp.ok)throw Error('Unable to load groups');
      const result=await resp.json();
      if(!modal.open||id!==pocketSeq)return;
      const groups=result.groups,base=result.n?result.hits/result.n:0;
      pane=groups.sector.length?'sector':'industry';
      pick='';
      let order='rate',dir=-1;
      modal.innerHTML='<div class="study-head"><div><h2>Pockets of strength</h2><span>'+esc(label)+' / '+result.hits+' passed of '+result.n+' screened &nbsp; / &nbsp; '+pc(result.hits,result.n)+' overall</span></div><div class="lab-spacer"></div>'+
        button('p-close','Close <kbd>Esc</kbd>')+'</div><div class="lab-tools">'+
        tabs('pocket',{sector:'Sectors',industry:'Industries',ref:'Indices & ETFs',idx:'My IDX'},pane)+
        '<label>Min screened <input type="number" id="p-min" min="1" value="'+(result.n>150?5:1)+'"></label><label id="p-est-label" title="For unclassified stocks, estimate using their industry if at least 3 labeled peers have a 60% majority."><input id="p-est" type="checkbox"> Infer gaps</label><label><input id="p-zero" type="checkbox"> Show zero</label><span class="lab-spacer"></span>'+button('p-txt','Export matches')+button('p-grid','Open matches','btn-primary')+'</div>'+
        '<div class="p-layout"><div class="table-scroll"><table class="matrix p-table"><thead id="p-head"></thead><tbody id="p-rows"></tbody></table></div>'+
        '<aside id="p-side"></aside></div><div class="lab-foot" id="p-foot"></div>';
      const get=()=>groups[pane].find(g=>g.name===pick);
      const open=tv=>{
        const g=get();if(!g)return;
        const set=new Set(g.hits);
        modal.close();charts(rows.filter(r=>set.has(r.tv)),tv,g.name+' / Matches');
      };
      function select(){
        const g=get();
        $('p-grid').disabled=$('p-txt').disabled=!g?.hits.length;
        $('p-side').innerHTML=g?'<h3>'+esc(g.name)+'</h3><strong>'+pc(g.hits.length,g.n)+'</strong><p>'+g.hits.length+' passed out of '+g.n+' screened</p><div class="eyebrow">Matching stocks</div><div class="m-preview">'+g.hits.map(t=>'<button data-match="'+esc(t)+'">'+esc(t.split(':')[1])+'</button>').join('')+'</div>':'';
      }
      function paint(){
        modal.querySelectorAll('[data-pocket]').forEach(b=>b.classList.toggle('on',b.dataset.pocket===pane));
        const estimate=pane==='sector' && $('p-est').checked;
        const list=groups[estimate?'expanded':pane];
        $('p-est-label').hidden=pane!=='sector'||!result.estimates;
        for(const g of list){
          g.matches=g.hits.length;g.rate=g.matches/g.n||0;
          g.share=g.matches/result.hits||0;
        }
        const visible=list.filter(g=>g.n>=Math.max(1,+$('p-min').value) && (g.matches || $('p-zero').checked))
          .sort((a,b)=>(order==='name'?a.name.localeCompare(b.name):a[order]-b[order])*dir || b.matches-a.matches || b.n-a.n);
        if(!visible.some(g=>g.name===pick))pick=visible[0]?.name||'';
        $('p-head').innerHTML='<tr>'+[['name','Group'],['rate','Pass rate'],['matches','Passed'],['n','Screened'],['share','Share of hits'],['lift','vs overall']].map(([k,name])=>'<th data-by="'+(k==='lift'?'rate':k)+'">'+name+(k===order?(dir>0?' &uarr;':' &darr;'):'')+'</th>').join('')+'</tr>';
        $('p-rows').innerHTML=visible.map(g=>'<tr class="'+(pick===g.name?'selected':'')+'" data-pickgroup="'+esc(g.name)+'"><td>'+esc(g.name)+'</td><td><div class="p-rate"><i style="width:'+100*g.rate+'%"></i><em style="left:'+base*100+'%"></em></div><b>'+pc(g.matches,g.n)+'</b></td><td>'+g.matches+'</td><td>'+g.n+'</td><td>'+pc(g.matches,result.hits)+'</td><td class="'+hue(g.rate-base)+'">'+signed((g.rate-base)*100,' pp')+'</td></tr>').join('')||'<tr><td colspan="6">No groups meet these filters.</td></tr>';
        const mapped=new Set(list.flatMap(g=>g.hits)).size;
        $('p-foot').textContent=mapped+' of '+result.hits+' matches classified. '+(estimate?result.estimates+' estimated. ':'')+(pane==='idx'||pane==='ref'?'Membership overlaps. ':pane==='sector'?(context().meta.market==='us'?'Nasdaq classifications. ':'Nifty constituent sectors. '):'')+'Pass rate = passed / screened in group. The tick marks the overall rate. Share uses all matches.';
        select();
      }
      $('p-est').onchange=paint;$('p-min').oninput=paint;$('p-zero').onchange=paint;
      $('p-grid').onclick=()=>open(null);
      $('p-txt').onclick=()=>downloadTxt('Strength_'+pane+'.txt',get().hits.join(','));
      $('p-close').onclick=()=>modal.close();
      modal.onclick=e=>{
        const el=e.target.closest('[data-pocket],[data-by],[data-pickgroup],[data-match]');
        if(!el)return;
        const d=el.dataset;
        if(d.match){open(d.match);return;}
        if(d.pickgroup){
          pick=d.pickgroup;modal.querySelectorAll('[data-pickgroup]').forEach(tr=>tr.classList.toggle('selected',tr===el));select();return;
        }
        if(d.pocket){pane=d.pocket;pick='';}
        if(d.by){dir=order===d.by?-dir:d.by==='name'?1:-1;order=d.by;}
        paint();
      };
      paint();
    }catch(e){modal.innerHTML='<div class="lab-empty">'+esc(e.message)+' / Esc to close</div>';}
  }
  modal.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]')||!['ArrowUp','ArrowDown'].includes(e.key))return;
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
  modal.addEventListener('close',()=>{modal.onclick=null;});
  return {show,key,strength};
};
