/* Latest-session review. Prices always use the benchmark's exact session dates. */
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
  function build(data,daily,windowData,span){
    const rows=new Map();
    return data.groups.map(g=>{
      const stocks=(daily.members[g.tv]||[]).map(tv=>{
        if(!rows.has(tv)){
          const [prev,close,rs]=daily.prices[tv]||[];
          const [start,end]=windowData.prices[tv]||[];
          rows.set(tv,{tv,name:ticker(tv),close,rs,today:change(prev,close),move:change(start,end)});
        }
        return rows.get(tv);
      });
      const up=stocks.filter(r=>r.move>0).length,down=stocks.filter(r=>r.move<0).length;
      const valid=stocks.filter(r=>r.move!=null).length;
      return {tv:g.tv,name:g.name,stocks,up,down,valid,breadth:valid?up/valid:null,
        move:change(g.values.at(-1-span),g.values.at(-1))};
    });
  }

  function create(host,root,shortName,activate){
    const {$,esc,stockLabel,stockMark}=host;
    const orders={groups:['move',-1],stocks:['move',-1]};
    let box,data,cfg,span=1,model,groups=[],stocks=[],group,stock,preferred;
    let controller,revision=0,selection=0,warm,chartTimer;
    const windows=new Map();
    const prefKey='chartview.tracker',resumeKey=prefKey+'.resume';
    let resume;
    function remember(){
      if(!box || !group)return;
      try{
        sessionStorage.setItem(resumeKey,JSON.stringify({family:cfg.group,group:group.tv,stock:stock?.tv,span,orders}));
      }catch{}
    }
    const opts={tf:'D',type:'c',rsi:false,hd:false,auto:true,drawing:false,expand,disarm};
    try{
      const saved=JSON.parse(localStorage.getItem(prefKey)||'{}');
      for(const key of ['tf','type','rsi','hd','auto'])if(key in saved)opts[key]=saved[key];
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
        </div>
        <div class="tr-grid">
          <section class="tr-list"><div class="tr-title" id="tr-gt"></div><div id="tr-groups"></div></section>
          <section class="tr-list"><div class="tr-title" id="tr-st"></div><div id="tr-stocks"></div></section>
          <section class="tr-right">
            <div class="tr-tools">
              ${segment('tf',{D:'D',W:'W',M:'M',Q:'Q'})}
              ${segment('type',{c:'Candle',ha:'HA',l:'Line'})}
              <button data-tr="rsi" title="RSI spread (5 minus 14)">RSI Spread</button>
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
        if(k==='expand'||k==='save')continue;
        const on=k==='span'?+b.dataset.value===span:k==='draw'?opts.drawing:b.dataset.value?opts[k]===b.dataset.value:opts[k];
        b.classList.toggle('on',!!on);
        b.setAttribute('aria-pressed',String(!!on));
      }
    }
    function hide(){
      if(!box)return;
      ++revision;
      cancelChart();
      controller.abort();
      windows.clear();
      box.remove();
      opts.drawing=false;
      box=data=model=group=stock=resume=null;
      groups=stocks=[];
    }
    function snapshot(n){
      if(!windows.has(n)){
        const query=new URLSearchParams({group:cfg.group,start:data.dates.at(-1-n),end:data.dates.at(-1)});
        windows.set(n,chartRequest('/api/matrix?'+query,{signal:controller.signal}).then(r=>{
          if(!r.ok)throw Error('Could not read member prices');
          return r.json();
        }));
      }
      return windows.get(n);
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
            Object.assign(orders,item.orders);
          }
        }catch{}
      }
      data=series;cfg=config;preferred=resume?.group||active;
      if(span>=data.dates.length)span=1;
      const ticket=++revision,ref=data.reference,meta=host.context().meta;
      const end=data.dates.at(-1),start=data.dates.at(-1-span);
      $('perf-source').textContent='Latest session · '+end+'  /  '+periods[span]+' vs '+start+
        (meta.major_only?'  /  Major stocks · '+(meta.market==='us'?'$1B+ · $25M turnover':'₹5,000 Cr+'):'');
      $('perf-source').title='Member counts use the selected stock filter. Group returns and RS use the full group and market.';
      controls();
      if(!model){
        cancelChart();
        $('tr-groups').scrollTop=0;
        group=stock=null;groups=stocks=[];
        $('tr-groups').textContent=$('tr-stocks').textContent='';
        $('tr-gt').textContent='Reading members…';
        $('tr-st').textContent='Stocks';
        $('tr-index').textContent='';
        message('Reading closing prices…');
        try{
          const [daily,windowData]=await Promise.all([snapshot(1),snapshot(span)]);
          if(ticket!==revision)return;
          model=build(data,daily,windowData,span);
        }catch{
          if(ticket!==revision)return;
          windows.clear();
          $('tr-gt').textContent='Prices unavailable';
          return message('Could not load members. <button class="btn" data-tr="retry">Retry</button>');
        }
      }
      const q=cfg.q.trim().toUpperCase();
      groups=model.filter(g=>!cfg.only||cfg.favorites.includes(g.tv)).map(g=>{
        if(!q||g.name.toUpperCase().includes(q))return g;
        const matches=g.stocks.filter(s=>(q.includes(':')?s.tv:s.name).includes(q));
        return matches.length?{...g,matches}:null;
      }).filter(Boolean);
      $('tr-index').innerHTML=esc(ref.name)+' '+pct(change(ref.values.at(-1-span),ref.values.at(-1)))+
        '<span class="tr-summary"> <span class="up">↑ '+groups.filter(g=>g.move>0).length+'</span> / <span class="dn">↓ '+groups.filter(g=>g.move<0).length+'</span> groups</span>';
      groupTable();
      selectGroup(groups.find(g=>g.tv===preferred)||groups.find(g=>g.stocks.length)||groups[0],resume?.stock||stock?.tv);
      resume=null;
    }
    function table(kind,cols,body){
      const [field,dir]=orders[kind];
      $('tr-'+kind).innerHTML=body?'<table><thead><tr>'+cols.map(([id,label,tip])=>
        '<th><button title="'+esc(tip||label)+'" data-kind="'+kind+'" data-field="'+id+'"'+
        (id===field?' class="sorted"':'')+'>'+label+(id===field?(dir<0?' ↓':' ↑'):'')+'</button></th>').join('')+
        '</tr></thead><tbody>'+body+'</tbody></table>':'<div class="tr-empty">No '+kind+' in this view</div>';
    }
    function groupTable(){
      groups.sort(compare(orders.groups));
      $('tr-gt').innerHTML=esc(host.groupTitles[cfg.group])+' <small>'+groups.length+'</small>';
      table('groups',[['name','Group'],['breadth','Up / Dn','Sort by share rising over the selected period'],['move',periods[span]]],
        groups.map((g,i)=>'<tr data-tg="'+i+'"><td title="'+esc(g.name)+'">'+esc(shortName(g))+'</td>'+
        '<td title="'+g.up+' up, '+g.down+' down, '+(g.valid-g.up-g.down)+' flat, '+(g.stocks.length-g.valid)+' missing">'+
        (g.valid?'<span class="up">'+g.up+'</span> / <span class="dn">'+g.down+'</span><i style="--rise:'+100*g.breadth+'%;--fall:'+100*g.down/g.valid+'%"></i>':'—')+
        '</td><td>'+pct(g.move)+'</td></tr>').join(''));
    }
    function stockTable(){
      stocks.sort(compare(orders.stocks));
      $('tr-st').innerHTML=group?'<span title="'+esc(group.name)+'">'+esc(group.name)+'</span><small>'+
        (group.matches?stocks.length+' / ':'')+group.stocks.length+(group.stocks.length===1?' stock':' stocks')+'</small>':'Stocks';
      const cols=[['name','Symbol'],['rs','RS','12-month relative strength rank'],[span===1?'move':'today','Today']];
      if(span!==1)cols.push(['move',periods[span]]);
      table('stocks',cols,stocks.map((r,i)=>'<tr data-ts="'+i+'"><td title="'+esc(r.tv)+' · Right-click to flag or save">'+
        '<span data-tr-mark="'+esc(r.tv)+'">'+stockMark(r.tv)+'</span>'+stockLabel(r.tv,r.name)+'</td>'+
        '<td class="'+(r.rs>=80?'tr-rs':'')+'">'+(r.rs??'—')+'</td>'+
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
      $('tr-stocks').scrollTop=0;
      selectStock(stocks.find(r=>r.tv===keep)||stocks[0]);
    }
    function cancelChart(){
      ++selection;
      clearTimeout(chartTimer);clearTimeout(warm);
    }
    function message(html){
      $('tr-message').hidden=!html;
      $('tr-message').innerHTML=html;
      $('tr-plot').hidden=!!html;
      $('perf-charts').disabled=!stocks.some(r=>r.close!=null);
      box.querySelector('[data-tr="save"]').disabled=!stock;
      box.querySelector('[data-tr="draw"]').disabled=!!html;
      if(html)$('tr-foot').textContent='';
    }
    function selectStock(row){
      cancelChart();
      stock=row;
      disarm();
      const i=stocks.indexOf(row);
      highlight('tr-stocks',i);
      if(!row)return message('No matching stocks. Try another group or clear the filters.');
      const current=selection;
      function plot(){
        if(current!==selection)return;
        const chart=host.trackerPeek(row.tv);
        if(!chart)return message('No local chart for '+esc(row.tv));
        message('');
        host.trackerPlot($('tr-plot'),opts,chart);
        footer();
        warm=setTimeout(()=>{
          const next=[i+1,i+2,i+3,i-1,i-2].map(j=>stocks[j]?.tv).filter(Boolean);
          if(next.length)host.trackerLoad(next).catch(()=>{});
        },45);
      }
      if(host.trackerPeek(row.tv))return plot();
      message('Loading '+esc(row.name)+'…');
      chartTimer=setTimeout(async()=>{
        try{await host.trackerLoad([row.tv]);}
        catch{if(current===selection)message('Could not load chart. <button data-tr="retry" class="btn">Retry</button>');return;}
        plot();
      },30);
    }
    function footer(){
      const chart=stock && host.trackerPeek(stock.tv);
      if(!chart||!$('tr-message').hidden)return;
      const anchor=chart.preview_av?.d,info=host.info(stock.tv);
      const label=chart.last_day!==data.dates.at(-1)?'Last bar '+chart.last_day:info.industry||info.sector||stock.tv;
      $('tr-foot').innerHTML=opts.drawing?'Click a bar for pivot or AVWAP · Esc to cancel':
        '<span>'+esc(label)+'</span>'+(opts.auto?'<span class="'+(anchor?'tr-anchor':'')+'">'+
        (anchor?'Swing AVWAP · '+esc(anchor):'No swing AVWAP')+'</span>':'')+
        '<span class="lab-spacer"></span><span>Alt + click to draw</span>';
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
      if(stock)host.stockMenu(anchor,stock.tv,data.dates.at(-1));
    }
    function open(){
      const rows=stocks.filter(r=>r.close!=null);
      if(rows.length)host.charts(rows,null,group.name);
    }
    function click(e){
      const el=e.target.closest('button,[data-tg],[data-ts]');
      if(!el)return;
      const {tg,ts,field,kind,tr,value}=el.dataset;
      if(tg!=null)return selectGroup(groups[+tg]);
      if(ts!=null)return selectStock(stocks[+ts]);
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
        if(span===+value || +value>=data.dates.length)return;
        span=+value;model=null;preferred='';orders.groups=['move',-1];orders.stocks=['move',-1];
        return render(data,cfg,preferred);
      }
      if(['tf','type','rsi','hd','auto'].includes(tr)){
        opts[tr]=value||!opts[tr];
        const {tf,type,rsi,hd,auto}=opts;
        try{localStorage.setItem(prefKey,JSON.stringify({tf,type,rsi,hd,auto}));}catch{}
        controls();
        if(stock)selectStock(stock);
      }
    }
    function key(e){
      if(!box||host.anyPopOpen()||e.altKey||e.metaKey||e.ctrlKey||e.target.closest('input,select,textarea,[contenteditable]'))return false;
      const k=e.key.toLowerCase();
      if(k==='escape'&&opts.drawing)disarm();
      else if(k==='f'||(k==='escape'&&box.classList.contains('tr-full')))expand();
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
    return {render,hide,key,open,remember};
  }
  return {create,build,compare};
})();
if(typeof module!=='undefined')module.exports=MarketTracker;
