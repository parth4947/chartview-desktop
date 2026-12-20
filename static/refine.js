/* The header, screener and stock sheet all read the same in-memory snapshot. */
window.createRefinements = function(host) {
  'use strict';
  const {$,esc,closePops,context,ruleText,setSeen,toast}=host;
  const company=$('company'), history=$('alert-history'), chip=$('identity');
  const symbol=tv=>tv.split(':').slice(1).join(':')||tv;
  const head=(id,title,subtitle)=>'<header><div><h2 id="'+id+'">'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></div><button class="btn" data-close>Close <kbd>Esc</kbd></button></header>';
  for(const d of [company,history]){
    d.addEventListener('click',e=>{
      if(e.target.closest('[data-close]'))d.close();
      if(e.target===d){
        const r=d.getBoundingClientRect();
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
      }
    });
  }
  let catalog=new Map(),generation=0,ready=false;
  const empty={sector:'',industry:'',groups:[],title:'',search:''};
  const info=tv=>catalog.get(tv)||empty;
  async function refresh(){
    const ticket=++generation;
    try{
      const res=await chartRequest('/api/memberships');
      if(!res.ok)throw Error();
      const {groups,stocks,corrections={}}=await res.json();
      if(ticket!==generation)return;
      const order={Theme:0,Sector:1,Broad:2};
      catalog=new Map(Object.entries(stocks).map(([tv,[sector,industry,ids]])=>{
        const matches=ids.map(i=>groups[i]).sort((a,b)=>order[a.category]-order[b.category]||a.n-b.n);
        const title=matches.map(g=>g.name).join(' · ');
        const search=[sector,industry,title,...matches.map(g=>g.link)].join(' ').toUpperCase();
        return [tv,{sector:sector||'',industry:industry||'',groups:matches,title,search,fixes:corrections[tv]||[]}];
      }));
      ready=true;
      identity(context().focus);
      host.refreshSetups();
    }catch{ if(ticket===generation)toast('Could not load memberships. Reload to retry.'); }
  }
  function identity(tv){
    chip.hidden=!tv||tv.startsWith('IDX:');
    if(chip.hidden)return;
    const x=info(tv);
    const label=[...new Set([x.sector,x.industry].filter(Boolean))].join(' · ') || (ready?'Memberships':'Loading groups…');
    const title=label+(x.title?' / '+x.title:'');
    chip.title=title+' (Shift+I)';
    chip.innerHTML='<span>'+esc(label)+'</span><b>'+(x.groups.length?x.groups.length+(x.groups.length===1?' group':' groups'):'Details')+' &#8964;</b>';
  }
  function profile(tv){
    if(!tv||tv.startsWith('IDX:'))return toast('Select a stock first.');
    closePops();
    const x=info(tv);
    const lists=context().wls.filter(l=>l.symbols.includes(tv));
    const section=(title,items)=>items.length?'<section><h3>'+title+'</h3>'+items.join('')+'</section>':'';
    const buttons=g=>'<button type="button" data-members="'+esc(g.tv)+'" class="co-row" title="Open local member charts"><b>'+esc(g.name)+'</b>'+
      '<small>'+esc(g.kind)+(g.link?' &middot; '+esc(g.link):'')+(g.source?.toLowerCase().includes('proxy')?' &middot; proxy':'')+'</small><i>&rsaquo;</i></button>';
    const listButtons=l=>'<button class="co-list" data-watch="'+esc(l.name)+'">'+esc(l.name)+'</button>';
    company.innerHTML=head('co-heading',symbol(tv),tv+'  /  Current memberships')+
      '<div class="co-base"><div><small>Sector</small><b>'+esc(x.sector||'Unclassified')+'</b></div><div><small>Industry</small><b>'+esc(x.industry||'Unclassified')+'</b></div></div>'+
      '<div class="co-groups">'+[['Theme','Themes'],['Sector','Sectors'],['Broad','Broad indices']].map(([key,title])=>section(title,x.groups.filter(g=>g.category===key).map(buttons))).join('')+
      (!x.groups.length?'<p>No matching index or fund in the current library.</p>':'')+
      section('My indices',lists.filter(l=>/^IDX /i.test(l.name)).map(listButtons))+
      section('Watchlists',lists.filter(l=>!/^IDX /i.test(l.name)).map(listButtons))+
      (x.fixes?.length?'<details class="co-fixes"><summary>Adjusted price history ('+x.fixes.length+')</summary>'+
        x.fixes.map(([d,f,label])=>'<p>Before '+esc(d)+' &times; '+f.toFixed(7)+' &middot; '+esc(label)+'</p>').join('')+
        '<p>Applied to daily prices before calculating indicators. Original prices are retained.</p></details>':'')+
      '</div><footer>Choose a group to open its local charts. Chart filters still apply.</footer>';
    if(!company.open)company.showModal();
  }
  chip.onclick=()=>profile(context().focus);
  document.addEventListener('click',e=>{
    const trigger=e.target.closest('[data-company]');
    if(trigger)profile(trigger.dataset.company);
  });
  company.onclick=e=>{
    const b=e.target.closest('[data-members],[data-watch]');
    if(!b)return;
    company.close();
    if(b.dataset.watch)host.openGroupInChartView(null,'idx',b.dataset.watch);
    else host.openGroupInChartView(b.dataset.members,'ref','');
  };

  // Crossings are dated by the market session. A later sync may discover
  // several of them at once, so the recorded detection time is separate.
  let filter='all',scope='',busy=false;
  const value=e=>{
    const label=e.type==='av'?'Close − AVWAP':e.type==='rsi'?'RSI spread':e.type==='price'?'Close':e.ref==='sma'?'haDelta − SMA3':'haDelta';
    const val=e.val==null?'—':String(e.val);
    return '<b>'+esc(val)+'</b><small>'+label+'</small>';
  };
  const detected=e=>e.detected_at?new Date(e.detected_at).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}):e.det||'—';
  function filtered(){
    const q=$('log-find').value.trim().toUpperCase(),type=$('log-kind').value;
    return context().events.filter(e=>(!scope||e.tv===scope)&&(filter==='all'||!e.seen)&&
      (!type||type===e.type)&&(!q||[e.tv,e.date,ruleText(e)].join(' ').toUpperCase().includes(q)));
  }
  function repaint(){
    if(!history.open)return;
    const {events,alerts,astate}=context(),rows=filtered();
    const unread=rows.filter(e=>!e.seen).length,watching=alerts.filter(a=>!astate[a.id]?.done).length;
    $('log-count').textContent=rows.length+' shown  ·  '+unread+' unread  ·  '+watching+' active rules';
    $('log-bulk').disabled=!unread||busy;
    $('log-charts').disabled=!events.length&&!watching;
    history.querySelectorAll('[data-log]').forEach(el=>el.classList.toggle('on',filter===el.dataset.log));
    $('log-list').innerHTML=rows.length?'<table><thead><tr><th>Session</th><th>Stock</th><th>Condition</th><th>Reading</th><th>Detected locally</th><th>Review</th></tr></thead><tbody>'+
      rows.map(e=>'<tr class="'+(e.seen?'':'fresh')+'"><td><button class="read-dot" title="'+(e.seen?'Mark unread':'Mark read')+'" aria-label="'+(e.seen?'Mark unread':'Mark read')+'" data-seen-log="'+esc(e.id)+'"></button>'+esc(e.date)+'</td>'+
        '<td><button class="stock-link" data-now="'+esc(e.tv)+'" title="Open current charts">'+esc(symbol(e.tv))+'</button><small>'+esc(e.tv.split(':')[0])+'</small></td>'+
        '<td><div class="log-rule"><span class="'+(e.dir==='above'?'up':'down')+'">'+(e.dir==='above'?'↗':'↘')+'</span>'+esc(ruleText(e))+'</div></td><td>'+value(e)+'</td>'+
        '<td>'+esc(detected(e))+'</td><td><button class="btn btn-sm" data-at="'+esc(e.id)+'">Replay</button></td></tr>').join('')+'</tbody></table>':
      '<div class="log-empty"><strong>'+(events.length?'No triggers match this view':'No alerts triggered yet')+'</strong><p>'+(events.length?'Try clearing the search or choosing All.':'Press A on a stock chart to create an alert. Chartview checks completed daily sessions on open and sync.')+'</p></div>';
  }
  async function mark(ids,read){
    if(busy||!ids.length)return;
    busy=true;$('log-bulk').disabled=true;
    try{await setSeen(ids,read);$('log-message').textContent='';}
    catch{$('log-message').textContent='Could not save read status. Try again.';}
    finally{busy=false;repaint();}
  }
  function log(tv=''){
    closePops();filter='all';scope=tv;
    history.innerHTML=head('log-heading','Alert log','Crossings by session  /  '+(context().market==='us'?'US':'India'))+
      '<div class="log-tools"><div class="seg"><button data-log="all">All</button><button data-log="unread">Unread</button></div>'+
      (tv?'<button class="btn" id="log-scope" title="Show all stocks">'+esc(symbol(tv))+' ×</button>':'')+
      '<input type="search" id="log-find" placeholder="Stock, rule or date" aria-label="Search history">'+
      '<select id="log-kind" class="sel" aria-label="Condition"><option value="">All rules</option><option value="price">Price</option><option value="rsi">RSI spread</option><option value="hd">haDelta</option><option value="av">AVWAP</option></select>'+
      '<button class="btn" id="log-bulk">Mark shown read</button><button class="btn btn-primary" id="log-charts">Alert charts</button></div>'+
      '<div id="log-list"></div><footer><b id="log-count"></b><span id="log-message" role="status"></span>Session is the crossing date. Detection time is when Chartview checked the data.</footer>';
    history.showModal();repaint();
    $('log-find').oninput=$('log-kind').onchange=repaint;
    $('log-bulk').onclick=()=>mark(filtered().filter(e=>!e.seen).map(e=>e.id),true);
    $('log-charts').onclick=()=>{history.close();host.showAlerts(null,filter==='unread'?'new':'all');};
    if(tv)$('log-scope').onclick=e=>{scope='';e.currentTarget.remove();repaint();};
  }
  history.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset;
    if(d.log){filter=d.log;repaint();}
    if(d.seenLog||d.at){
      const row=context().events.find(r=>r.id===(d.seenLog||d.at));
      if(!row)return;
      if(d.at){
        if(!row.seen)mark([row.id],true);
        host.replay(row.tv,row.date);
      }else mark([row.id],!row.seen);
    }
    if(d.now){history.close();host.showAlerts(d.now,'all');}
  };
  $('b-alview').onclick=()=>log();
  return {identity,profile,log,info,refresh,repaint};
};

