// Keep the history cursor separate from the latest actionable lists.
window.createPulse = function ($, openCharts) {
  const labels = {
    e10:'10D', e20:'20D', e50:'50D', e200:'200D', w10:'10W',
    adv:'Advances', dec:'Declines', hi52:'Highs', lo52:'Lows'
  };
  const metrics = [
    ['Above EMA', 'e10','e20'], ['Above 50D EMA','e50'], ['Above 200D EMA','e200'],
    ['Above 10W EMA','w10'], ['Advances / declines','adv','dec'], ['52-week highs / lows','hi52','lo52']
  ];
  const colors = {e10:'#135ce0', e20:'#963cc0', e50:'#027d8c', e200:'#4257af', w10:'#097864',
                  adv:'#008569', dec:'#d83655', hi52:'#008569', lo52:'#d83655'};
  const pct = k => k[0]==='e' || k[0]==='w';
  const plot = $('ov-plot'), cards = $('ov-kpis'), shifts = $('ov-shifts');
  const spans = {'1M':21,'3M':63,'6M':126,'1Y':252};
  let metric=0, span='3M', history=[], rows=[], cursor=0, lists={}, x;
  const fmt = (r,k) => pct(k) ? (r.total ? 100*r[k]/r.total : r[k]).toFixed(1)+'%' : r[k].toLocaleString('en-US');
  const value = (r,k) => pct(k) ? 100*r[k]/r.total : r[k];
  const date = r => new Date(r.day+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  function paths(keys, width, height, low, high, left=0, top=0) {
    return keys.map(k => {
      const points=rows.map((r,i) => (left+i*width/Math.max(1,rows.length-1)).toFixed(2)+','+
        (top+height*(high-value(r,k))/(high-low||1)).toFixed(2)).join(' ');
      return '<polyline points="'+points+'" fill="none" stroke="'+colors[k]+'" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
    }).join('');
  }
  function drawCards(r) {
    cards.innerHTML=metrics.map(([name,...keys],i)=>{
      const series=rows.flatMap(day=>keys.map(k=>value(day,k)));
      const lines=series.length ? paths(keys,180,33,Math.min(...series),Math.max(...series),0,3) : '';
      return '<button aria-pressed="'+(i===metric)+'"><span>'+name+'</span><strong>'+
        keys.map(k=>'<span style="color:'+colors[k]+'">'+(i===0?'<small>'+labels[k]+'</small> ':'')+
          '<b data-value="'+k+'">'+fmt(r,k)+'</b></span>').join('')+'</strong>'+
        '<svg viewBox="0 0 180 39" preserveAspectRatio="none" aria-hidden="true">'+lines+'</svg></button>';
    }).join('');
  }
  function inspect(i) {
    if(!rows.length)return;
    cursor=Math.max(0,Math.min(rows.length-1,i));
    const r=rows[cursor], [, ...keys]=metrics[metric];
    cards.querySelectorAll('[data-value]').forEach(el=>el.textContent=fmt(r,el.dataset.value));
    const readout=$('ov-readout');
    readout.innerHTML='<b>'+r.day+'</b> · '+r.total.toLocaleString('en-US')+' priced '+
      keys.map(k=>'<strong style="color:'+colors[k]+'">'+labels[k]+' '+fmt(r,k)+'</strong>').join('');
    plot.setAttribute('aria-valuenow',cursor);
    plot.setAttribute('aria-valuetext',readout.textContent);
    $('ov-cursor').setAttribute('transform','translate('+x(cursor)+' 0)');
    keys.forEach((k,j)=>$('ov-dot'+j).setAttribute('cy',plotY(r,k)));
  }
  let plotY;
  function draw(){
    if(!history.length)return;
    rows=history.slice(-spans[span]);
    const [name,...keys]=metrics[metric];
    $('ov-title').textContent=metric===0?'Above the 10D and 20D EMAs':name;
    $('ov-spans').innerHTML=Object.keys(spans).map(s=>'<button class="'+(s===span?'on':'')+'">'+s+'</button>').join('');
    drawCards(rows.at(-1));
    const percentage=pct(keys[0]);
    const peak=Math.max(...rows.flatMap(r=>keys.map(k=>r[k])));
    const step=peak>400?100:peak>40?10:1;
    const max=percentage?100:Math.max(4,Math.ceil(peak/(step*4))*4*step);
    const last=rows.length-1;
    x=i=>54+670*i/Math.max(last,1);
    plotY=(r,k)=>14+174*(1-value(r,k)/max);
    let svg='';
    for(let i=0;i<=4;i++){
      const y=14+174*i/4;
      svg+='<text text-anchor="end" x="46" y="'+(y+4)+'">'+max*(4-i)/4+(percentage?'%':'')+'</text>'+
        '<path d="M54 '+y+'h670" stroke="'+(i===2&&percentage?'#93aac9':'#dfe7f0')+'" stroke-dasharray="4 3"/>';
    }
    const ticks=Math.min(last,6);
    for(let j=0;j<=ticks;j++){
      const i=Math.round(j*last/(ticks||1));
      svg+='<text text-anchor="middle" x="'+x(i)+'" y="211">'+date(rows[i])+'</text>';
    }
    plot.innerHTML='<svg viewBox="0 0 752 220" preserveAspectRatio="none" aria-hidden="true">'+svg+
      paths(keys,670,174,0,max,54,14)+'<g id="ov-cursor"><path d="M0 12v177" stroke="#8095ac"/>'+
      keys.map((k,i)=>'<circle id="ov-dot'+i+'" r="4" stroke="white" fill="'+colors[k]+'"/>').join('')+'</g></svg>';
    plot.setAttribute('aria-valuemin',0);
    plot.setAttribute('aria-valuemax',last);
    inspect(last);
  }
  function drawShifts(){
    const pairs=Object.entries(lists);
    if(!pairs.length){shifts.textContent='Six sessions needed for comparison.';return;}
    $('ov-window').textContent=date(history.at(-6))+' → '+date(history.at(-1));
    const peak=Math.max(1,...pairs.flatMap(([,s])=>[s.gained.length,s.lost.length]));
    const bar=(k,side,n)=>'<button class="'+side+'" data-list="'+k+'" data-side="'+side+'" '+
      (n?'':'disabled')+' title="Open '+n+' stocks that '+side+' the '+labels[k]+' EMA">'+
      '<i style="width:'+n/peak*100+'%"></i><b>'+n+'</b></button>';
    shifts.innerHTML='<div><span>EMA</span><span>Lost</span><span>Regained</span><span>Net</span></div>'+
      pairs.map(([k,s])=>{
        const a=s.gained.length,b=s.lost.length;
        return '<div title="'+s.compared+' eligible stocks on both dates"><b>'+labels[k]+'</b>'+
          bar(k,'lost',b)+bar(k,'gained',a)+'<b style="color:'+(a>b?colors.adv:a<b?colors.dec:'inherit')+'">'+(a>b?'+':'')+(a-b)+'</b></div>';
      }).join('')+'<p>Latest 5 sessions · Compare the same stocks at both closes. Select a count to open their charts.</p>';
  }
  plot.onpointermove=e=>{
    const rect=plot.getBoundingClientRect();
    inspect(Math.round(((e.clientX-rect.left)*752/rect.width-54)/670*(rows.length-1)));
  };
  plot.onpointerleave=()=>inspect(rows.length-1);
  plot.onkeydown=e=>{
    const i={ArrowLeft:cursor-1,ArrowRight:cursor+1,Home:0,End:rows.length-1}[e.key];
    if(i!=null){e.preventDefault();inspect(i);}
  };
  cards.onclick=e=>{
    const b=e.target.closest('button');
    if(b && rows.length){metric=[...cards.children].indexOf(b);draw();cards.children[metric].focus({preventScroll:true});}
  };
  $('ov-spans').onclick=e=>{if(e.target.matches('button')){span=e.target.textContent;draw();}};
  shifts.onclick=e=>{
    const b=e.target.closest('button');
    if(b)openCharts(lists[b.dataset.list][b.dataset.side],labels[b.dataset.list]+' EMA · '+b.dataset.side+' in 5 sessions');
  };
  $('ov-guide').onclick=e=>{
    $('ov-help').hidden=!$('ov-help').hidden;
    e.target.setAttribute('aria-expanded',!$('ov-help').hidden);
  };
  function error(){
    plot.textContent='History unavailable. Reopen Overview to retry.';
    shifts.textContent='';
  }
  return {
    start(b,priced){
      rows=history=[];
      drawCards(b);
      $('ov-window').textContent=$('ov-spans').textContent=$('ov-readout').textContent=shifts.textContent='';
      $('ov-readout').textContent=priced==null?'':priced.toLocaleString('en-US')+' priced in the latest session';
      plot.textContent='Building daily history from cached prices. The first calculation can take a few minutes.';
    },
    show(data){
      history=data.history;
      lists=data.shifts;
      if(!history.length)return error();
      draw();
      drawShifts();
    },error
  };
};

// A latest-session snapshot, independent of the breadth chart's hover date.
window.createLeaders = function($,esc,open){
  const panel=$('ov-leaders'), lists=$('lead-lists'), sector=$('lead-sectors');
  let mode='combined', version=0, sources, us;
  function board(data,family,title){
    const groups=family==='Sector'?data.groups.filter(g=>g.category==='Sector'):data.groups;
    const {top,count}=Leadership.leaders(groups,data.dates.length-1,mode);
    const peak=key=>Math.max(.01,...top.map(r=>Math.abs(r[key]||0)));
    const scales={week:peak('week'),month:peak('month')};
    function cell(r,key){
      const v=r[key];
      if(v==null)return '<span>—</span>';
      const width=100*Math.abs(v)/scales[key];
      return '<span class="lead-return '+key+(v<0?' negative':'')+'">'+
        (v>0?'+':'')+v.toFixed(2)+'%<i style="width:'+width+'%"></i></span>';
    }
    const lines=top.map(r=>{
      const name=esc(r.name.replace(/^Nifty /,'').replace(/ Index$/,''));
      const change=r.gain==null?'—':r.gain===0?'• 0':(r.gain>0?'↑ ':'↓ ')+Math.abs(r.gain);
      const tip=esc(r.name)+' · '+(r.was?'#'+r.was+' → ':'')+'#'+r.rank+' · Open in Tracker';
      return '<button class="lead-line" data-family="'+family+'" data-tv="'+esc(r.tv)+'" title="'+tip+'">'+
        '<b>'+r.rank+'</b><span class="lead-name"><strong>'+name+'</strong>'+
        '<small>1W '+(r.weekRank?'#'+r.weekRank:'—')+' &nbsp; 1M '+(r.monthRank?'#'+r.monthRank:'—')+'</small></span>'+
        cell(r,'week')+cell(r,'month')+
        '<span class="lead-shift '+(r.gain>0?'rise':r.gain<0?'fall':'')+'">'+change+'</span></button>';
    });
    return '<div class="lead-board"><div class="lead-line lead-head"><strong>'+title+' <small>· '+count+' ranked</small></strong>'+
      '<span>1W</span><span>1M</span><span>Δ rank</span></div>'+
      (lines.join('')||'<p>No qualifying groups for this comparison.</p>')+'</div>';
  }
  function paint(){
    if(!sources)return;
    for(const b of $('lead-mode').children){
      const on=b.dataset.mode===mode;
      b.classList.toggle('on',on);
      b.setAttribute('aria-pressed',String(on));
    }
    const [library,industries]=sources;
    $('lead-date').textContent='Top 5 · '+library.dates.at(-1);
    lists.innerHTML=board(library,sector.checked?'Sector':'ref',sector.checked?'Sectors':us?'US library':'Nifty Library')+
      board(industries,'ind','Industries');
    const basis=mode==='week'?'5-session return':mode==='month'?'21-session return':'Combined = 1W rank + 1M rank. Lowest sum wins.';
    $('lead-note').textContent=basis+'  ·  Δ rank vs 5 sessions ago  ·  Select a group to open Tracker';
  }
  $('lead-mode').onclick=e=>{if(e.target.dataset.mode){mode=e.target.dataset.mode;paint();}};
  sector.onchange=paint;
  lists.onclick=e=>{
    const row=e.target.closest('button[data-tv]');
    if(row)open(row.dataset.family,row.dataset.tv);
  };
  return async isUS=>{
    const ticket=++version;
    try{
      const data=await Promise.all(['ref','ind'].map(async family=>{
        const response=await chartRequest('/api/performance?group='+family);
        if(!response.ok)throw Error();
        return response.json();
      }));
      if(ticket!==version)return;
      if(!data[0].dates.length || data[0].dates.at(-1)!==data[1].dates.at(-1))throw Error();
      sources=data;us=isUS;
      paint();panel.hidden=false;
    }catch{
      if(ticket===version)panel.hidden=true;
    }
  };
};
