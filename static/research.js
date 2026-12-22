/* Chartview research tools. Loaded once, with no price queries until opened. */
// Preserve each chart and its canvas. Replace only the forming point when
// earlier points match. A rolling window or a revised indicator needs setData.
window.replaySeries = (() => {
  const previous = new WeakMap();
  function same(a,b) {
    for (const k in a) if (a[k]!==b[k]) return false;
    for (const k in b) if (a[k]!==b[k]) return false;
    return true;
  }
  return (series, points, replaying=true) => {
    const old=previous.get(series);
    if (replaying) previous.set(series,points);
    else previous.delete(series);
    if (replaying && old?.length && points.length) {
      const n=points.length-1;
      if ((old.length===n || (old.length===n+1 && old[n].time===points[n].time)) &&
          old[0].time===points[0].time && old.every((p,i)=>i===n || same(p,points[i]))) {
        if (!old[n] || !same(old[n],points[n])) series.update(points[n]);
        return;
      }
    }
    series.setData(points);
  };
})();

window.createResearch = function createResearch(host) {
  'use strict';
  const { $, esc, priceText: px, fpct, fmt, cap, toast, downloadTxt, scopeOptions, icon, context, charts } = host;
  const LW = window.LightweightCharts;
  const radar = $('tab-radar'), journal = $('tab-journal'), dialog = $('study'), writer = $('write-note');
  const names = {rising_cup:'Rising Cup',ha_coil_w:'Weekly HA Coil',ha_coil_m:'Monthly HA Coil',
    ha_coil_q:'Quarterly HA Coil',darvas:'Darvas Box',vcp:'VCP',cup_handle:'Cup & Handle',
    bull_flag:'Bull Flag',rising_wedge:'Rising Wedge',blue_sky:'Blue Sky',multi_year:'Multi-Year',
    ipo_base:'IPO Base',bonde_4pct:'Bonde 4%+'};
  const tfs = ['D','W','M','Q'];
  const label = id => names[id] || id;
  const color = x => x == null ? '' : x>0?'up':x<0?'dn':'';
  const sign = x => x == null ? '-' : (x>0?'+':'')+x;
  const options = (values, match) => values.map(([v,s])=> '<option value="'+esc(v)+'"'+(String(match)===String(v)?' selected':'')+'>'+esc(s)+'</option>').join('');
  const btn = (id,text,cls='',title='') => '<button class="btn '+cls+'" id="'+id+'" title="'+esc(title)+'">'+text+'</button>';
  const stat = (name,value,cls='') => '<div><small>'+name+'</small><strong class="'+cls+'">'+value+'</strong></div>';
  const hint = txt => '<div class="lab-empty">'+esc(txt)+'</div>';
  const money = n => n == null ? '-' : px(n);
  const symbol = tv => tv.split(':').slice(1).join(':');

  const memory = k => 'chartview.v16_2.'+(context().meta.market||'in')+'.'+k;
  function read(k, def) {
    try { return JSON.parse(localStorage.getItem(memory(k)) || localStorage.getItem(memory(k).replace('v16_2','v16')) || localStorage.getItem(memory(k).replace('v16_2','v15')) || 'null') ?? def; } catch { return def; }
  }
  function write(k, obj) {
    try { localStorage.setItem(memory(k),JSON.stringify(obj)); }
    catch { toast('Could not save browser settings.'); }
  }
  async function api(path,data={},url='/api/study/') {
    const r = await chartRequest(url+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const obj = await r.json();
    if (!r.ok) throw Error(obj.error || 'Local data request failed.');
    return obj;
  }
  const empty = () => ({scope:'all',lens:'matches',closed:false,rs3m:'',rs:'',rs1m:'',delta:'',tight:'',adr:'',
    rsi:'',ha:'',stage:'',min:'',hide:false,ids:[],mode:'any',q:'',sort:'rs3m',direction:-1});
  let filters, previous, source=[], rows=[], current='', offset=0, seq=0, selected=[], view='', peek=0, detailTF='D';
  let detailType='h';
  const radarTypes=[['c','Candles'],['h','HA'],['l','Line']];
  let detailPlot, slider, studyPlots=[], replayData, dialogSeq=0, journalRows=[], status='All', origin='';
  const limit=75;
  // Starting points for exploration. All rules remain editable in Filters.
  const examples=[
    ['HA coils near pivot',{lens:'pivot',ids:['ha_coil_w','ha_coil_m','ha_coil_q'],sort:'proximity',direction:1}],
    ['Weekly trend, daily turn',{lens:'all',ha:'W',rsi:'turn'}],
    ['Tight RS leaders',{lens:'matches',rs3m:'80',tight:'0.8',ha:'WM',sort:'tight',direction:1}],
    ['Emerging strength',{lens:'all',delta:'15',rsi:'W',sort:'rs_chg'}],
    ['Breakout with overlap',{lens:'break',min:'2',sort:'count'}]
  ];
  const changed = h => h.previous && h.previous!==h.stage;
  const near = (h,r) => h.stage==='forming' && h.pivot>0 && r.adr20>0 && r.last<=h.pivot && 100*(h.pivot/r.last-1)<=r.adr20;
  const lenses = [
    ['matches','Setups','At least one active setup',h=>!!h],
    ['pivot','Near pivot','Forming, at or below pivot and within one daily ADR(20)',near],
    ['break','Breakouts','Scanner stage is Breakout',h=>h.stage==='breakout'],
    ['coil','HA coils','Weekly, monthly or quarterly HA coil',h=>h.id.startsWith('ha_coil_')],
    ['stack','Overlap','At least two active setups on one stock',(h,r)=>r.all.length>=2],
    ['new','Changes','New matches or changed stages since the previous saved market date',changed],
    ['all','All stocks','Include stocks without active patterns',()=>true]
  ];
  const passes = (r,f) => {
    if (f.hide && context().seen.has(r.tv)) return false;
    if (f.q && !(r.tv+' '+r.group+' '+host.info(r.tv).search).toLowerCase().includes(f.q.toLowerCase().trim())) return false;
    for (const [key,val] of [['rs3m',f.rs3m],['rs',f.rs],['rs1m',f.rs1m],['rs_chg',f.delta],['adr20',f.adr]]) {
      if (val!=='' && (r[key]==null || r[key]<+val)) return false;
    }
    if (f.tight!=='' && (r.tight==null || r.tight>+f.tight)) return false;
    if (f.min!=='' && r.all.length<+f.min) return false;
    if (f.ha && ![...f.ha].every(tf=>r.tf[tf][0]>0)) return false;
    if (f.rsi==='turn') {
      const d=r.tf.D;
      if (!(d[2]>0 && d[3]!=null && d[3]<=0 && r.tf.W[2]>0)) return false;
    } else if (f.rsi && ![...f.rsi].every(tf=>r.tf[tf][2]>0)) return false;
    return true;
  };
  function screen(list,lens) {
    const f=filters, out=[];
    for (const r of list) {
      const candidates=r.all.filter(h=>lens[3](h,r) && (!f.stage || f.stage===h.stage));
      if (f.ids.length && !f.ids[f.mode==='all'?'every':'some'](id=>candidates.some(h=>h.id===id))) continue;
      if (!candidates.length && (lens[0]!=='all' || f.stage)) continue;
      const main=candidates.find(h=>f.ids.includes(h.id)) || candidates[0];
      out.push({...r, main, count:r.all.length, gap:main?.dist, proximity:main?.dist==null?null:Math.abs(main.dist)});
    }
    return out;
  }
  function sortRows() {
    const {sort:k,direction:d}=filters;
    rows.sort((a,b)=>{
      const value=r=>k==='groups'?host.info(r.tv).groups.length:
        k==='sector'||k==='industry'?host.info(r.tv)[k]||null:r[k];
      const x=value(a),y=value(b);
      if (x==null || y==null) return (x==null)-(y==null);
      return d*(typeof x==='string'?x.localeCompare(y):x-y) || (b.rs3m||0)-(a.rs3m||0) || a.tv.localeCompare(b.tv);
    });
  }
  const indicators=[['','Any'],['W','Weekly'],['DW','D + W'],['WM','W + M'],['DWM','D + W + M'],['DWMQ','All four']];
  function controls() {
    const f=filters, scans=read('scans',[]);
    const field=(key,name,kind,attrs='')=>'<label>'+name+(Array.isArray(kind)?
      '<select class="sel" data-rule="'+key+'">'+options(kind,f[key])+'</select>':
      '<input type="number" placeholder="Any" data-rule="'+key+'" value="'+esc(f[key])+'" '+attrs+'>')+'</label>';
    return '<div class="lab-title"><div><h2>Setup radar</h2><span id="rad-sub"></span></div>'+
      '<select id="rad-scope" class="sel" aria-label="Scope">'+scopeOptions()+'</select>'+
      '<div class="lab-spacer"></div><select class="sel" id="saved-scan" aria-label="Saved screens">'+options([['','Load screen']],'')+'<optgroup label="Starter screens">'+
      options(examples.map(([title],i)=>['starter'+i,title]))+'</optgroup><optgroup label="Saved screens">'+
      options(scans.map((s,i)=>[i,s.title]))+'</optgroup>'+'</select>'+
      btn('rad-strength','Strength','pocket-btn','Which sectors and industries passed this screen?')+btn('rad-save','Save screen')+btn('rad-list','+ Watchlist','','Create a permanent list from the filtered results')+btn('rad-export','Export TXT')+btn('rad-open','Open charts','btn-primary')+'</div>'+
      '<div id="lenses"></div><div class="lab-tools"><label class="find">'+icon('search')+'<input id="rad-find" placeholder="Stock or group" value="'+esc(f.q)+'"></label>'+
      btn('rad-rules',icon('sliders')+' Filters')+btn('rad-reset','Reset')+
      '<label title="The matrix and momentum rules use the last completed bar on each timeframe. Setup definitions stay unchanged."><input type="checkbox" id="rad-closed" '+(f.closed?'checked':'')+'> Closed bars</label>'+
      '<label><input type="checkbox" id="rad-hide" '+(f.hide?'checked':'')+'> Unreviewed</label>'+
      '<label><input type="checkbox" id="rad-groups" '+(read('membershipColumns',false)?'checked':'')+'> Memberships</label>'+
      '<span class="lab-spacer"></span><span id="sel-list"></span>'+btn('compare','Compare')+'</div>'+
      '<div id="rad-filter" hidden><div class="rule-fields">'+
      field('rs3m','3M RS min',0,'min="1" max="99"')+field('rs','12M RS min',0,'min="1" max="99"')+field('rs1m','1M RS min',0,'min="1" max="99"')+
      field('delta','12M RS Δ over 1M',0)+field('tight','Tightness max',0,'step="0.05" min="0"')+
      field('adr','ADR % min',0,'step="0.1" min="0"')+field('min','Setups min',0,'min="1" max="13"')+
      field('stage','Setup stage',[['','Any'],['forming','Forming'],['breakout','Breakout'],['climbing','Climbing']])+
      field('ha','Green HA',indicators)+field('rsi','Positive RSI spread',[...indicators,['turn','D crosses up, W positive']])+
      field('mode','Patterns',[['any','Match any'],['all','Match all']])+'</div><div class="pattern-picks">'+
      context().catalog.map(m=>'<button data-pick="'+esc(m.id)+'" class="'+(f.ids.includes(m.id)?'on':'')+'" title="'+esc(m.name)+'">'+esc(label(m.id))+'</button>').join('')+'</div></div>'+
      '<div class="lab-body"><div class="rad-main"><div class="table-scroll"><table class="matrix"><thead id="rad-head"></thead><tbody id="rad-body"></tbody></table></div>'+
      '<div class="lab-foot"><span id="rad-total"></span><span class="lab-spacer"></span><span>HA body / RSI spread &nbsp; * forming</span>'+btn('rad-prev','Prev')+btn('rad-next','Next')+'</div></div><aside id="inspect"></aside></div>';
  }
  async function loadRadar(rebuild=true) {
    const token=++seq;
    if (!filters) {
      filters={...empty(),...read('lastRadar',{})}; selected=read('compare',[]);
      if(StockRS.fields.includes(filters.sort))filters.sort='rs3m';
      const type=read('radarType','h');
      if(radarTypes.some(([v])=>v===type))detailType=type;
    }
    if (rebuild) {
      disposeDetail();
      radar.innerHTML=controls();
      $('rad-scope').value=filters.scope;
      if (!$('rad-scope').value) $('rad-scope').value=filters.scope='all';
      $('rad-find').oninput=e=>{filters.q=e.target.value; refresh();};
      $('rad-scope').onchange=e=>{filters.scope=e.target.value; current=''; loadRadar(false);};
      $('rad-closed').onchange=e=>{filters.closed=e.target.checked; loadRadar(false);};
      $('rad-groups').onchange=e=>{
        write('membershipColumns',e.target.checked);
        if(!e.target.checked&&['sector','industry','groups'].includes(filters.sort))filters.sort='s';
        refresh();
      };
      if(['sector','industry','groups'].includes(filters.sort))$('rad-groups').checked=true;
      $('rad-hide').onchange=e=>{filters.hide=e.target.checked; refresh();};
      $('saved-scan').onchange=e=>{
        if(e.target.value==='') return;
        if(e.target.value.startsWith('starter')){
          filters={...empty(),scope:filters.scope,...examples[+e.target.value.slice(7)][1]};
          current=''; loadRadar(); $('rad-filter').hidden=false; return;
        }
        const item=read('scans',[])[+e.target.value];
        if(item) {filters={...empty(),...item.filters}; current=''; loadRadar();}
      };
      $('rad-filter').onchange=e=>{
        if(e.target.dataset.rule) {filters[e.target.dataset.rule]=e.target.value; refresh();}
      };
    }
    $('rad-sub').textContent='Reading local screens...';
    radar.classList.add('waiting');
    try {
      const d=await api('radar',{scope:filters.scope,closed:filters.closed});
      if (token!==seq) return;
      previous=d.previous;
      source=d.rows.map(r=>({...r,all:Object.entries(r.hits).map(([id,h])=>({...h,id}))
        .sort((a,b)=>Math.abs(a.dist??Infinity)-Math.abs(b.dist??Infinity))}));
      refresh();
    } catch(e) {if(token===seq) {$('rad-sub').textContent=e.message; source=[]; rows=[]; paint();}}
    finally { if(token===seq) radar.classList.remove('waiting'); }
  }
  function refresh() {
    if(filters.scope==='all') $('rad-scope').options[0].textContent='Full universe ('+source.length+' priced)';
    const base=source.filter(r=>passes(r,filters));
    const active=lenses.find(l=>l[0]===filters.lens) || lenses[0];
    $('lenses').innerHTML=lenses.map(l=>{
      const found=screen(base,l);
      if(l===active) rows=found;
      return '<button data-lens="'+l[0]+'" class="'+(l===active?'on':'')+'" title="'+l[2]+'">'+l[1]+' <b>'+found.length+'</b></button>';
    }).join('');
    const n=[...StockRS.fields,'delta','tight','adr','ha','rsi','stage','min'].filter(k=>filters[k]!=='').length+filters.ids.length;
    $('rad-rules').innerHTML=icon('sliders')+' Filters'+(n?' ('+n+')':'');
    $('rad-rules').classList.toggle('on',!!n || !$('rad-filter').hidden);
    $('rad-sub').textContent=source.length.toLocaleString('en-US')+' stocks  /  '+context().meta.asof+(previous?'  /  vs '+previous:'');
    sortRows();
    const i=rows.findIndex(r=>r.tv===current);
    current=rows[Math.max(0,i)]?.tv || '';
    offset=Math.floor(Math.max(0,i)/limit)*limit;
    write('lastRadar',filters);
    paint();
  }
  const columns=[['s','Stock'],['last','Close'],['chg','Day %'],['rs3m','RS 3M'],['rs','12M'],['rs1m','1M'],['rs_chg','Δ 12M'],['','D W M Q'],['tight','Tight'],['count','Setups'],['proximity','Pivot %']];
  const tips=['Stock and industry','Last real close','Daily change','3-month rank','12-month weighted rank','1-month rank','Change in weighted 12M RS over one month','Top half is HA close minus open. Bottom half is RSI(5) minus RSI(14).','ADR(5) / ADR(20)','All active matches. Label shows closest qualifying pivot.','Real close vs displayed pivot. Sort by absolute distance.'];
  function lights(r) {
    const part=v=>v==null || !v?'#cbd5e1':v>0?'#139782':'#df5870';
    return '<div class="tf-lights">'+tfs.map(tf=>{
      const [hd,,rs,,open]=r.tf[tf];
      return '<i style="--a:'+part(hd)+';--b:'+part(rs)+'" title="'+tf+(open?' forming':'')+' | haDelta '+fmt(hd)+' | RSI spread '+fmt(rs)+'">'+(open?'*':'')+'</i>';
    }).join('')+'</div>';
  }
  function paint() {
    const expanded=$('rad-groups').checked;
    const extra=expanded?['sector','industry','groups'].map(key=>'<th class="member-col '+(filters.sort===key?'sorted':'')+'" data-sort="'+key+'">'+cap(key)+(filters.sort===key?(filters.direction===1?' &uarr;':' &darr;'):'')+'</th>').join(''):'';
    $('rad-head').innerHTML='<tr><th></th>'+columns.map(([k,t],i)=>'<th title="'+tips[i]+'" '+(k?'data-sort="'+k+'"':'')+' class="'+(k===filters.sort?'sorted':'')+'">'+t+(k===filters.sort?(filters.direction===1?' &#8593;':' &#8595;'):'')+'</th>').join('')+extra+'</tr>';
    $('rad-body').innerHTML=rows.slice(offset,offset+limit).map((r,i)=>{
      const h=r.main, stale=r.last_day!==context().meta.asof;
      return '<tr tabindex="-1" data-i="'+(i+offset)+'" class="'+(r.tv===current?'chosen':'')+'"><td><input aria-label="Compare '+esc(r.s)+'" type="checkbox" data-check="'+esc(r.tv)+'" '+(selected.includes(r.tv)?'checked':'')+'></td>'+
        '<td><b>'+host.tradingView.link(r.tv,r.s,detailTF,detailType)+'</b><small title="'+esc(r.group)+'">'+esc(stale?'As of '+r.last_day:expanded?r.tv.split(':')[0]:r.group || r.tv.split(':')[0])+'</small></td>'+
        '<td>'+money(r.last)+'</td><td class="'+color(r.chg)+'">'+fpct(r.chg)+'</td><td title="'+StockRS.tip(StockRS.values(r))+'"><b class="'+(r.rs3m>=80?'strong-rs':'')+'">'+(r.rs3m??'-')+'</b></td><td>'+(r.rs??'-')+'</td><td>'+(r.rs1m??'-')+'</td><td class="'+color(r.rs_chg)+'">'+sign(r.rs_chg)+'</td><td>'+lights(r)+'</td><td>'+fmt(r.tight)+'</td>'+
        '<td>'+(h?'<span class="hit-label">'+esc(label(h.id))+'</span>'+(r.count>1?' <b class="more-hits">+'+(r.count-1)+'</b>':'')+'<small class="stage-'+esc(h.stage)+'">'+(changed(h)?esc(cap(h.previous))+' &rarr; ':'')+esc(cap(h.stage))+'</small>':'-')+
        '</td><td class="'+color(h?.dist)+'">'+fpct(h?.dist)+'</td>'+(expanded?host.membershipCells(r.tv):'')+'</tr>';
    }).join('') || '<tr><td colspan="12">'+hint(filters.lens==='new'&&!previous?'Baseline recorded. Changes appear after a different market date is loaded.':'No matching stocks. Try a different scope or reset the screen.')+'</td></tr>';
    $('rad-total').textContent=rows.length?(offset+1)+' - '+Math.min(offset+limit,rows.length)+' of '+rows.length:'No results';
    $('rad-prev').disabled=offset===0;
    $('rad-next').disabled=offset+limit>=rows.length;
    $('rad-strength').disabled=$('rad-list').disabled=$('rad-open').disabled=$('rad-export').disabled=!rows.length;
    $('rad-body').closest('.table-scroll').scrollTop=0;
    radar.querySelector('.chosen')?.scrollIntoView({block:'nearest'});
    updateSelection();
    inspect();
  }
  function updateSelection() {
    $('compare').disabled=!selected.length;
    $('compare').textContent='Compare'+(selected.length?' ('+selected.length+')':'');
    $('sel-list').innerHTML=selected.length?'<button data-clear="1" title="Clear '+esc(selected.join(', '))+'">Clear</button>':'';
    radar.querySelectorAll('[data-check]').forEach(el=>{el.checked=selected.includes(el.dataset.check);});
    write('compare',selected);
  }
  function toggle(tv) {
    if(selected.includes(tv)) selected=selected.filter(x=>x!==tv);
    else if(selected.length===6) toast('Choose up to six stocks for comparison.');
    else selected.push(tv);
    updateSelection();
  }
  function choose(i) {
    if(!rows[i]) return;
    current=rows[i].tv;
    if(i<offset || i>=offset+limit) {offset=Math.floor(i/limit)*limit; paint();}
    else {
      radar.querySelector('.chosen')?.classList.remove('chosen');
      radar.querySelector('[data-i="'+i+'"]')?.classList.add('chosen');
      inspect();
    }
    const chosen=radar.querySelector('.chosen');
    chosen?.focus({preventScroll:true});
    chosen?.scrollIntoView({block:'nearest',inline:'nearest'});
  }

  function newPlot(el) {
    return LW.createChart(el,{
      autoSize:true,layout:{textColor:'#61758a',fontSize:10,fontFamily:'Segoe UI,Arial',attributionLogo:false},
      grid:{vertLines:{visible:false},horzLines:{color:'#edf1f6'}},
      rightPriceScale:{borderVisible:false,scaleMargins:{top:.09,bottom:.23}},
      timeScale:{borderColor:'#e2eaf3',rightOffset:2,fixLeftEdge:true},
      crosshair:{mode:LW.CrosshairMode.Normal},
      handleScale:{mouseWheel:false},handleScroll:{mouseWheel:false}
    });
  }
  function candles(el,chart,tf,pivot,type='h') {
    const plot=newPlot(el);
    const pane=el.id.startsWith('rep-') && $('rep-ind').value;
    const base={lastValueVisible:false,priceLineVisible:false};
    const candle=plot.addSeries(LW.CandlestickSeries,{...base,upColor:'#07957e',downColor:'#e44f66',
      wickUpColor:'#058271',wickDownColor:'#d83a56',borderVisible:false});
    const price=plot.addSeries(LW.LineSeries,{...base,color:'#174b83',lineWidth:2});
    const ema=plot.addSeries(LW.LineSeries,{...base,color:'#356ddc',lineWidth:1,crosshairMarkerVisible:false});
    const volume=plot.addSeries(LW.HistogramSeries,{...base,priceScaleId:'vol',priceFormat:{type:'volume'}});
    volume.priceScale().applyOptions({scaleMargins:{top:.83,bottom:0}});
    let lastLine,pivotLine,owner;
    function priceLines(series,last){
      if(owner!==series){
        if(lastLine)owner.removePriceLine(lastLine);
        if(pivotLine)owner.removePriceLine(pivotLine);
        owner=series;
        lastLine=series.createPriceLine({price:last,color:'#354b65',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:''});
        if(pivot>0)pivotLine=series.createPriceLine({price:pivot,color:'#b86904',lineWidth:1,lineStyle:2,axisLabelVisible:el.id!=='peek-chart',title:''});
      }else lastLine.applyOptions({price:last});
    }
    let line,sma,rail,av,previousType,precision;
    if(pane){
      const opts={...base,lineWidth:2,color:'#1962bc'};
      line=plot.addSeries(LW.LineSeries,opts,1);
      line.createPriceLine({price:0,color:'#a2b0be',lineWidth:1,lineStyle:2,axisLabelVisible:false});
      if(pane==='hd') sma=plot.addSeries(LW.LineSeries,{...opts,color:'#da850b',lineWidth:1},1);
      if(pane==='r' && (tf==='D'||tf==='W')){
        line.priceScale().applyOptions({scaleMargins:{top:.1,bottom:.2}});
        rail=plot.addSeries(LW.HistogramSeries,{...base,priceScaleId:'htf'},1);
        rail.priceScale().applyOptions({scaleMargins:{top:.9,bottom:0}});
      }
      plot.panes()[0].setStretchFactor(73);plot.panes()[1].setStretchFactor(27);
    }
    function update(c,mode){
      const data=c[tf], bars=data[mode==='h'?'h':'c'];
      const digits=c.last<1?4:2;
      if(precision!==digits){
        precision=digits;
        const priceFormat={type:'price',precision,minMove:10**-precision};
        candle.applyOptions({priceFormat});price.applyOptions({priceFormat});
      }
      if(mode!==previousType){
        if(mode==='l')replaySeries(candle,[]);
        else if(previousType==='l')replaySeries(price,[]);
        candle.applyOptions({visible:mode!=='l'});
        price.applyOptions({visible:mode==='l'});
        previousType=mode;
      }
      if(mode==='l'){
        replaySeries(price,bars.map(([time,,,,value])=>({time,value})));
      }else{
        replaySeries(candle,bars.map(([time,open,high,low,close])=>({time,open,high,low,close})));
      }
      priceLines(mode==='l'?price:candle,c.last);
      replaySeries(ema,bars.map(([time],i)=>data.e['20'][i]==null?{time}:{time,value:data.e['20'][i]}));
      replaySeries(volume,data.c.map(([time,o,,,close],i)=>({time,value:data.v[i],color:close>=o?'#addfd5':'#f5bec9'})));
      const anchored=c.study_av?.[tf]||[];
      if(anchored.length && !av)av=plot.addSeries(LW.LineSeries,{...base,color:'#9b3fbe',lineWidth:2,pointMarkersVisible:true,pointMarkersRadius:1.5});
      if(av)replaySeries(av,anchored.map(([time,value])=>({time,value})));
      if(line){
        const numbers=k=>bars.map(([time],i)=>data[k][i]==null?{time}:{time,value:data[k][i],
          ...(k==='r'?{color:(data[k][i+1]??data[k][i])>0?'#009477':'#d8455c'}:{})});
        replaySeries(line,numbers(pane));
        if(sma)replaySeries(sma,numbers('hs'));
        if(rail)replaySeries(rail,data.rail.length?bars.map(([time],i)=>({time,value:1,color:data.rail[i]>0?'#5dc8b8':data.rail[i]<0?'#ef7989':'#cad4e1'})):[]);
      }
    }
    update(chart,type);
    plot.timeScale().fitContent();
    return {remove:()=>plot.remove(),update};
  }
  function disposeDetail(){++peek; if(detailPlot) detailPlot.remove(); detailPlot=null;}
  function hitList(list) {
    return list.map(h=>'<div class="hit"><div><b>'+esc(label(h.id))+'</b><span class="stage-'+esc(h.stage)+'">'+(changed(h)?esc(cap(h.previous))+' &rarr; ':'')+esc(cap(h.stage))+'</span></div>'+
      (h.pivot?'<div><span>Pivot '+px(h.pivot)+'</span><b class="'+color(h.dist)+'">'+fpct(h.dist)+'</b></div>':'')+
      '<small>'+esc(h.note)+'</small></div>').join('');
  }
  const focusRow=()=>rows.find(r=>r.tv===current);
  const previews=new Map();
  async function inspect() {
    disposeDetail();
    const r=focusRow(), token=peek, el=$('inspect');
    if(!r) {el.innerHTML=hint('Select a stock to inspect its structure.'); return;}
    const h=r.main;
    const pivot=h?.pivot;
    el.innerHTML='<div class="detail-top"><div><h3><button class="stock-link" title="View memberships" data-company="'+esc(r.tv)+'">'+esc(r.s)+' &#8964;</button></h3><span>'+esc(r.group || r.tv)+' / '+esc(r.last_day)+'</span></div><div><h3>'+money(r.last)+'</h3><b class="'+color(r.chg)+'">'+fpct(r.chg)+'</b></div></div>'+
      '<div class="detail-actions">'+btn('rad-focus','Focus','btn-primary','Enter')+btn('rad-replay','Replay','','B')+btn('rad-note',icon('book')+' Record','','K')+'</div>'+
      '<div class="detail-chart-head"><div class="seg">'+tfs.map(tf=>'<button data-preview="'+tf+'" class="'+(tf===detailTF?'on':'')+'">'+tf+'</button>').join('')+'</div>'+
      '<select id="rad-type" aria-label="Radar chart type">'+options(radarTypes,detailType)+'</select>'+
      '<span><b class="ema-line">EMA 20</b> &nbsp; '+(pivot>0?'<b class="pivot-key">Pivot '+money(pivot)+'</b>':'Real close')+'</span></div>'+
      '<div id="peek-chart"></div><div class="lab-stats">'+stat('ADR 20',r.adr20==null?'-':fmt(r.adr20)+'%')+stat('vs 52W high',fpct(r.pct_52wh))+
      stat('To pivot',pivot && r.adr20>0?fmt((pivot/r.last-1)*100/r.adr20)+' ADR':'-')+'</div>'+
      (pivot>=r.last ? '<div id="rad-alert-row">'+btn('rad-alert','Alert on daily close above '+money(pivot),'','Create a one-time price crossing alert for this pivot')+'</div>' : '')+
      '<div class="detail-body"><div class="eyebrow">Active setups &nbsp; / &nbsp; '+r.count+'</div>'+hitList(h?[h,...r.all.filter(x=>x!==h)]:r.all)+'</div>';
    $('rad-type').onchange=e=>{
      detailType=e.target.value;
      host.tradingView.refresh($('rad-body'),detailTF,detailType);
      write('radarType',detailType);
      if(detailPlot)detailPlot.update(previews.get(r.tv),detailType);
    };
    el.scrollTop=0;
    try {
      await new Promise(done=>setTimeout(done,65));
      if(token!==peek) return;
      if(!previews.has(r.tv)) {
        const d=await api('page',{symbols:[r.tv]},'/api/');
        if(token!==peek) return;
        if (!d.charts[r.tv]) throw Error('No data for preview.');
        previews.set(r.tv,d.charts[r.tv]);
        if(previews.size>32) previews.delete(previews.keys().next().value);
      }
      detailPlot=candles($('peek-chart'),previews.get(r.tv),detailTF,pivot,detailType);
    } catch(e) { if(token===peek) $('peek-chart').textContent=e.message; }
  }
  function saveScan() {
    const list=read('scans',[]);
    openDialog('Saved screens','Save screen');
    $('study-content').innerHTML='<form class="lab-form"><label>Name<input maxlength="65" required placeholder="e.g. Weekly coils near highs"></label>'+
      '<p>Saves the scope, tab, search, filters and sorting for the next review.</p><button class="btn btn-primary">Save current screen</button></form><div id="saved-list"></div>';
    const render=()=>{$('saved-list').innerHTML=list.map((x,i)=>'<div><b>'+esc(x.title)+'</b><button class="btn" data-forget="'+i+'">Remove</button></div>').join('');};
    render();
    $('saved-list').onclick=e=>{
      if(e.target.dataset.forget==null) return;
      list.splice(+e.target.dataset.forget,1); write('scans',list); render(); loadRadar();
    };
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const input=e.target.querySelector('input'), title=input.value.trim();
      if(!title) return;
      if(list.some(s=>s.title===title)){input.setCustomValidity('Choose a new name.'); input.reportValidity();return;}
      list.push({title,filters}); write('scans',list); dialog.close(); loadRadar();
    };
    const input=dialog.querySelector('input'); input.oninput=()=>input.setCustomValidity(''); input.focus();
  }
  radar.onclick=e=>{
    const el=e.target.closest('button, th, input, tr');
    if(!el) return;
    const d=el.dataset, r=focusRow();
    if (radar.classList.contains('waiting') && !['rad-reset','rad-rules'].includes(el.id)) return;
    if (d.check) { toggle(d.check); return; }
    if (d.i!=null) {choose(+d.i);return;}
    if (d.lens) {filters.lens=d.lens; current=''; refresh();return;}
    if (d.sort) {
      filters.direction=d.sort===filters.sort?-filters.direction:(['s','tight','proximity','sector','industry'].includes(d.sort)?1:-1);
      filters.sort=d.sort; current='';refresh();return;
    }
    if(d.preview) {detailTF=d.preview;host.tradingView.refresh($('rad-body'),detailTF,detailType);inspect();return;}
    if(d.pick) {
      const ids=filters.ids;
      filters.ids=ids.includes(d.pick)?ids.filter(k=>k!==d.pick):ids.concat(d.pick);
      el.classList.toggle('on',filters.ids.includes(d.pick)); current=''; refresh();return;
    }
    if(d.clear) {selected=[];updateSelection();return;}
    switch(el.id) {
      case 'rad-strength': host.strength(rows,{scope:filters.scope},'Radar / '+lenses.find(l=>l[0]===filters.lens)[1]);break;
      case 'rad-save': saveScan();break;
      case 'rad-rules': $('rad-filter').hidden=!$('rad-filter').hidden;el.classList.toggle('on',!$('rad-filter').hidden || el.textContent.includes('('));break;
      case 'rad-reset': filters=empty();current='';loadRadar();break;
      case 'rad-open': case 'rad-focus': openRadarCharts(el.id==='rad-focus');break;
      case 'rad-replay': replay(r.tv);break;
      case 'rad-note': note(r);break;
      case 'rad-next': choose(offset+limit);break;
      case 'rad-prev': choose(Math.max(0,offset-limit));break;
      case 'compare': compare();break;
      case 'rad-list': host.list(rows.map(r=>r.tv));break;
      case 'rad-alert': host.pivotAlert(r,r.main.pivot);break;
      case 'rad-export': downloadTxt('Radar_'+context().meta.asof+'.txt',rows.map(x=>x.tv).join(','));break;
    }
  };
  function openRadarCharts(focus) {
    if(rows.length) charts(rows,focus?current:null,lenses.find(l=>l[0]===filters.lens)[1]+' / '+$('rad-scope').selectedOptions[0].textContent,{scope:filters.scope});
  }
  function key(e) {
    const r=focusRow();
    if(!r || radar.classList.contains('waiting')) return false;
    if(e.target.tagName==='INPUT' && e.target.type==='checkbox' && e.key===' ') return false;
    const k=e.key.toLowerCase();
    if(k==='arrowdown'||k==='arrowup') choose(rows.indexOf(r)+(k==='arrowdown'?1:-1));
    else if(k==='enter') openRadarCharts(true);
    else if(k===' ') toggle(current);
    else if(k==='k') note(r);
    else if(k==='b') replay(current);
    else return false;
    e.preventDefault();return true;
  }

  // Research dialogs own their charts. Never replace the live grid or its caches.
  function releasePlots() {
    clearTimeout(slider);
    studyPlots.forEach(p=>p.remove());studyPlots=[];replayData=null;
    ++dialogSeq;
  }
  dialog.addEventListener('close',releasePlots);
  function openDialog(title,sub,wide=false) {
    releasePlots();
    dialog.classList.toggle('wide',wide);
    dialog.innerHTML='<div class="study-head"><div><h2>'+esc(title)+'</h2><span>'+esc(sub)+'</span></div><div class="lab-spacer"></div>'+btn('close-study','Close <kbd>Esc</kbd>')+'</div><div id="study-content"></div>';
    $('close-study').onclick=()=>dialog.close();
    dialog.showModal();
    if(wide) {dialog.tabIndex=-1;dialog.focus();}
  }
  async function compare() {
    openDialog('Compare strength','Real closes on shared dates, rebased to 0% at the left edge',true);
    const token=dialogSeq;
    $('study-content').innerHTML=hint('Aligning sessions...');
    try{
      const res=await api('compare',{symbols:selected});
      if(token!==dialogSeq) return;
      const series=Object.entries(res.series).map(([tv,values])=>({tv,data:new Map(values)}));
      const dates=[...series[0].data.keys()].filter(d=>series.every(s=>s.data.has(d)));
      if(dates.length<2) throw Error('Fewer than two shared trading dates. Try a different selection.');
      const palette=['#135bcd','#00937e','#e36a0e','#8c46c9','#d53866','#078aac','#67778a'];
      $('study-content').innerHTML='<div class="lab-tools"><div class="seg" id="cmp-length">'+[[21,'1M'],[63,'3M'],[126,'6M'],[252,'1Y']].map(([n,t])=>'<button data-span="'+n+'">'+t+'</button>').join('')+'</div><span id="cmp-range"></span><div class="lab-spacer"></div>'+btn('cmp-grid','Open charts','btn-primary')+'</div><div id="cmp-plot"></div><table class="matrix" id="cmp-table"></table>';
      const plot=newPlot($('cmp-plot'));studyPlots.push(plot);
      series.forEach((s,i)=>{
        s.color=palette[selected.includes(s.tv)?i:6];
        s.line=plot.addSeries(LW.LineSeries,{color:s.color,lineWidth:2,lastValueVisible:false,priceLineVisible:false,
          lineStyle:selected.includes(s.tv)?0:2,priceFormat:{type:'custom',formatter:v=>v.toFixed(1)+'%',minMove:.01}});
      });
      const draw=n=>{
        const range=dates.slice(-n-1);
        $('cmp-range').textContent=range[0]+' to '+range.at(-1)+'  /  '+(range.length-1)+' shared sessions';
        dialog.querySelectorAll('[data-span]').forEach(b=>b.classList.toggle('on',+b.dataset.span===n));
        for (const s of series) {
          const base=s.data.get(range[0]);
          let peak=base;
          s.dd=0;
          const points=range.map(time=>{
            const p=s.data.get(time);
            peak=Math.max(peak,p);
            s.dd=Math.min(s.dd,100*(p/peak-1));
            return {time,value:100*(p/base-1)};
          });
          s.gain=points.at(-1).value;
          s.line.setData(points);
        }
        const bench=series.find(s=>!selected.includes(s.tv));
        $('cmp-table').innerHTML='<thead><tr><th>Instrument</th><th>Start</th><th>Last</th><th>Change</th><th>Max drawdown</th><th>vs '+esc(bench?.tv||'benchmark')+' (pp)</th></tr></thead><tbody>'+
          [...series].sort((a,b)=>b.gain-a.gain).map(s=>'<tr><td><b style="color:'+s.color+'">'+esc(s.tv)+'</b></td><td>'+px(s.data.get(range[0]))+'</td><td>'+px(s.data.get(range.at(-1)))+'</td><td class="'+color(s.gain)+'">'+fpct(s.gain)+'</td><td>'+fpct(s.dd)+'</td><td>'+(bench && bench!==s?sign(+(s.gain-bench.gain).toFixed(2)):'-')+'</td></tr>').join('')+'</tbody>';
        plot.timeScale().fitContent();
      };
      $('cmp-length').onclick=e=>{if(e.target.dataset.span) draw(+e.target.dataset.span);};
      $('cmp-grid').onclick=()=>{dialog.close();charts(selected.map(tv=>({tv})),null,'Comparison');};
      draw(63);
    }catch(e){if(token===dialogSeq) $('study-content').innerHTML=hint(e.message);}
  }

  async function replay(tv,day) {
    openDialog('Market replay  /  '+tv,'Full history through the displayed session. Latest bars marked * are forming.',true);
    $('study-content').innerHTML='<div class="lab-tools replay-controls"><input type="date" id="rep-date" aria-label="Replay date">'+
      btn('rep-back','&larr;','', 'Previous session')+btn('rep-play','Play')+btn('rep-next','&rarr;','','Next session')+
      '<select id="rep-step" class="sel"><option value="1">1 session</option><option value="5">5 sessions</option><option value="21">21 sessions</option></select>'+
      '<input id="rep-track" type="range" min="0" aria-label="Session"><span id="rep-position"></span>'+
      '<select id="rep-ind" aria-label="Momentum pane"><option value="r">RSI spread</option><option value="hd">haDelta</option><option value="">Price only</option></select>'+
      btn('rep-anchor','Anchor','','Start daily OHLC4 AVWAP and measure change from the current real close')+'<select id="rep-type" aria-label="Chart type"><option value="h">HA</option><option value="c">Candles</option><option value="l">Line</option></select>'+btn('rep-note','Record','btn-primary')+'</div>'+
      '<div id="rep-grid"></div><div id="rep-footer"></div>';
    const grid=$('rep-grid'), track=$('rep-track'), calendar=$('rep-date');
    const state={tv,idx:0,anchor:null,playing:false,type:'h',loading:false,dates:[],chart:null,request:0};
    replayData=state;
    function stop() {state.playing=false;clearTimeout(slider);$('rep-play').textContent='Play';}
    function draw() {
      const c=state.chart;
      if(state.pane!==$('rep-ind').value){
        state.pane=$('rep-ind').value;
        studyPlots.forEach(p=>p.remove());
        grid.innerHTML=tfs.map(tf=>'<section><header></header><div id="rep-'+tf+'"></div></section>').join('');
        studyPlots=tfs.map(tf=>candles($('rep-'+tf),c,tf,null,state.type));
      }else studyPlots.forEach(p=>p.update(c,state.type));
      tfs.forEach((tf,i)=>{
        const d=c[tf],rs=d.r.at(-1),hd=d.hd.at(-1);
        grid.children[i].firstChild.innerHTML='<b>'+({D:'Daily',W:'Weekly',M:'Monthly',Q:'Quarterly'})[tf]+(d.f?' *':'')+'</b><span>RSI spread <b class="'+color(rs)+'">'+fmt(rs)+'</b></span><span>haDelta <b class="'+color(hd)+'">'+fmt(hd)+'</b></span>';
      });
      $('rep-footer').innerHTML='<b>'+esc(c.last_day)+' &nbsp; Real '+px(c.last)+'</b><b class="'+color(c.chg)+'">'+fpct(c.chg)+'</b><span class="ema-line">EMA 20</span><span>ADR '+fmt(c.D.a.at(-1))+'%</span>'+
        (state.anchor?'<b style="color:#9037ad">Anchor '+state.anchor+' / '+(c.since==null?'ahead':fpct(c.since)+' / AVWAP '+money(c.study_av.D.at(-1)?.[1]))+'</b>':'')+
        (Object.entries(state.hits).map(([sid,h])=>'<span class="rep-hit" title="'+esc(h.note)+'">'+esc(label(sid))+' / '+esc(cap(h.stage))+'</span>').join('') || '<span>No setups</span>');
    }
    async function load(d) {
      const ticket=++state.request;
      state.loading=true;
      $('rep-note').disabled=true;
      if(!state.chart)$('rep-position').textContent='Loading…';
      try{
        const key=d+'|'+state.anchor;
        state.cache ??= new Map();
        const res=state.cache.get(key) || await api('replay',{tv,day:d,anchor:state.anchor,step:!!state.dates.length});
        state.cache.set(res.chart.last_day+'|'+state.anchor,res);
        if(state.cache.size>16)state.cache.delete(state.cache.keys().next().value);
        if(replayData!==state || ticket!==state.request) return;
        if(res.dates) state.dates=res.dates;
        state.chart=res.chart;state.hits=res.hits;
        state.idx=state.dates.indexOf(res.chart.last_day);
        calendar.value=res.chart.last_day;calendar.min=state.dates[0];calendar.max=state.dates.at(-1);
        track.max=state.dates.length-1;track.value=state.idx;
        $('rep-position').textContent=(state.idx+1)+' / '+state.dates.length;
        draw();
        $('rep-note').textContent='Record'; $('rep-note').disabled=false;
        if(state.idx===state.dates.length-1) stop();
      }catch(e){
        if(replayData!==state || ticket!==state.request) return;
        stop();$('rep-position').textContent='Unavailable';$('rep-footer').textContent=e.message;
        if(state.chart) calendar.value=state.chart.last_day;
      }finally{
        if(replayData===state && ticket===state.request) {
          state.loading=false;
          $('rep-back').disabled=state.idx<=0;
          $('rep-next').disabled=$('rep-play').disabled=state.idx>=state.dates.length-1;
          if(state.playing) slider=setTimeout(()=>step(1),700);
        }
      }
    }
    function step(dir) {
      if(state.loading || !state.dates.length) return;
      const idx=Math.min(state.dates.length-1,Math.max(0,state.idx+dir*Number($('rep-step').value)));
      if(idx!==state.idx) load(state.dates[idx]);
    }
    $('rep-back').onclick=()=>{stop();step(-1);};
    $('rep-next').onclick=()=>{stop();step(1);};
    $('rep-play').onclick=()=>{if(state.playing) stop();else {state.playing=true;$('rep-play').textContent='Pause';step(1);}};
    $('rep-ind').onchange=()=>{if(state.chart)draw();};
    $('rep-anchor').onclick=e=>{
      if(!state.chart||state.loading)return;
      stop();state.anchor=state.anchor?null:state.chart.last_day;
      e.currentTarget.classList.toggle('on',!!state.anchor);
      e.currentTarget.textContent=state.anchor?'Clear anchor':'Anchor';
      load(state.chart.last_day);
    };
    $('rep-type').onchange=e=>{state.type=e.target.value;if(state.chart)draw();};
    $('rep-note').onclick=()=>{ stop(); note(state.chart); };
    calendar.onchange=()=>{stop();if(calendar.value && calendar.validity.valid) load(calendar.value);};
    track.onchange=()=>{stop();load(state.dates[+track.value]);};
    track.oninput=()=>{stop();$('rep-position').textContent=state.dates[+track.value]||'';};
    state.move=dir=>{stop();step(dir);};
    await load(day);
  }
  dialog.addEventListener('keydown',e=>{
    if(!replayData || ['SELECT','INPUT'].includes(e.target.tagName)) return;
    if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();replayData.move(e.key==='ArrowLeft'?-1:1);}
    if(e.key===' ' && e.target.tagName!=='BUTTON'){e.preventDefault();$('rep-play').click();}
  });

  // Dated observations, including optional retrospective notes from replay.
  const states=['Watching','Priority','Passed','Archived'];
  let editSeq=0;
  async function note(stock, optionsForNote={}) {
    if(!stock?.tv) return;
    const tv=stock.tv, token=++editSeq;
    const {asOf,replay:historical=false}=optionsForNote;
    const isReplay=historical || !!replayData;
    writer.innerHTML=hint('Checking saved notes...'); writer.showModal();
    try{
      if(asOf){
        const response=await chartRequest('/api/preview?'+new URLSearchParams({tv,tf:'D',end:asOf}));
        const data=response.ok && await response.json();
        if(!data?.bars?.length || !data.last) throw Error('No closing price available for this date.');
        stock={tv,last_day:data.last,last:data.bars.at(-1)[4]};
      }
      const day=stock.day || stock.last_day;
      const item=stock.id ? stock : (await api('journal',{notesOnly:true})).rows.find(o=>o.tv===tv && o.day===day);
      if(token!==editSeq || !writer.open) return;
      writer.innerHTML='<form class="lab-form"><div class="study-head"><div><small>JOURNAL &nbsp; / &nbsp; '+esc(day)+' &nbsp; / &nbsp; '+esc(item?.source || (isReplay?'Replay':'Live review'))+'</small><h2>'+esc(tv)+' &nbsp; '+money(item?.price??stock.last)+'</h2></div><div class="lab-spacer"></div><button type="button" class="btn" id="note-close">Close</button></div>'+
        '<label>Decision<select class="sel" name="status">'+options(states.map(s=>[s,s]),item?.status)+'</select></label>'+
        '<div class="note-prompt"><b>Observation</b><button type="button" class="btn btn-sm" id="note-template">Insert prompts</button></div>'+
        '<textarea aria-label="Observation" name="note" maxlength="3000" rows="6" placeholder="Example — Tight weekly base in a leading sector. I want a close above the range. A close below last week’s low would invalidate the idea.">'+esc(item?.note||'')+'</textarea>'+
        '<p>Local to this market. Forward returns start after the close on '+esc(day)+'.</p><div class="note-actions">'+
        (dialog.open || historical?'':'<button type="button" class="btn" id="note-replay">Replay history</button>')+
        '<div class="lab-spacer"></div><button class="btn btn-primary" id="note-submit">'+(item?'Save changes':'Save observation')+'</button></div><span class="dn" id="note-error"></span></form>';
      $('note-close').onclick=()=>writer.close();
      if($('note-replay')) $('note-replay').onclick=()=>{
        const form=writer.querySelector('form');
        if((form.elements.note.value!==(item?.note||'') || form.elements.status.value!==(item?.status||'Watching'))
            && !confirm('Discard unsaved changes to open Replay?')) return;
        writer.close(); replay(tv,stock.id?day:undefined);
      };
      const form=writer.querySelector('form');
      const field=form.elements.note;
      field.focus();
      $('note-template').onclick=()=>{
        const prefix=field.value ? '\n\n' : '';
        const prompts='What I see — \nConfirmation — \nInvalidation — \nWhy I chose this — ';
        if(field.value.length+prefix.length+prompts.length>field.maxLength)return;
        field.value+=prefix+prompts;
        const at=field.value.lastIndexOf(prompts)+prompts.indexOf('\n');
        field.focus();field.setSelectionRange(at,at);
        $('note-template').disabled=true;
      };
      form.onsubmit=async e=>{
        e.preventDefault();$('note-submit').disabled=true;
        try{
          await api('record',{tv,day,replay:isReplay,id:item?.id,version:item?.version,status:form.elements.status.value,note:form.elements.note.value});
          if(token!==editSeq) return;
          writer.close();
          if(view==='journal') {status='All';origin='';loadJournal();}
          if($('grid-replay').open) $('rp-status').textContent=tv+' · '+day+' · Saved in Journal';
          else if(!dialog.open) toast('Saved in Journal.');
          else if($('rep-note')) $('rep-note').textContent='Saved';
        }catch(err){if(token===editSeq){$('note-error').textContent=err.message;$('note-submit').disabled=false;}}
      };
    }catch(err){if(!writer.open||token!==editSeq)return;writer.innerHTML=hint(err.message)+btn('note-fail','Close');$('note-fail').onclick=()=>writer.close();}
  }
  function exportJournal() {
    const fields=['Symbol','Session','Source','Decision','Recorded close','Recorded RS','RS period','Setups','Sessions since','5D %','10D %','20D %','High %','Low %','Latest %','Through','Observation'];
    const cell=x=>{
      const v=x==null?'':String(x);
      return '"'+(typeof x==='string' && /^[=+@\-\t\r]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"';
    };
    const data=journalRows.map(r=>[r.tv,r.day,r.source,r.status,r.price,r.rs,r.rs_period||'12M',Object.keys(r.setups).map(label).join(' / '),r.age,...(r.forward||[null,null,null]),r.high,r.low,r.change,r.until,r.note]);
    downloadTxt('Journal_'+context().meta.asof+'.csv',[fields,...data].map(row=>row.map(cell).join(',')).join('\r\n'));
  }
  function outcomes(rows,i){
    const values=rows.map(r=>r.forward?.[i]).filter(Number.isFinite).sort((a,b)=>a-b);
    const n=values.length;
    return {n,median:n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null,
      positive:values.filter(v=>v>0).length};
  }
  function compareDecisions(rows){
    const lines=[];
    for(const source of ['Review','Replay']){
      for(const choice of ['Priority','Watching','Passed']){
        const group=rows.filter(r=>r.status===choice && r.source===source);
        if(!group.length)continue;
        lines.push('<tr><td>'+ (source==='Review'?'Live review':'Replay')+'</td><td><b>'+choice+'</b> · '+group.length+'</td>'+
          [0,1,2].map(i=>{
            const {n,median,positive}=outcomes(group,i);
            return '<td>'+(n?'<b class="'+color(median)+'">'+fpct(median)+'</b> · '+positive+'/'+n+' positive':'Awaiting data')+'</td>';
          }).join('')+'</tr>');
      }
    }
    if(!lines.length)return '<p>No decisions to compare yet. Record a Priority and a Passed idea during your next scan.</p>';
    return '<table class="matrix"><thead><tr><th>Source</th><th>Decision</th><th>5D median</th><th>10D median</th><th>20D median</th></tr></thead><tbody>'+
      lines.join('')+'</tbody></table><p>All current decisions matching your search and source, excluding Archived. Each horizon uses only completed observations. Small samples can be misleading.</p>';
  }
  async function loadJournal() {
    const token=++seq;
    journal.innerHTML=hint('Measuring subsequent sessions...');
    try{
      const d=await api('journal');
      if(token!==seq) return;
      journalRows=d.rows;
      journal.innerHTML='<div class="lab-title"><div><h2>Observation journal</h2><span>Real prices from the recorded close, through each stock\'s last session</span></div><div class="lab-spacer"></div>'+btn('jr-guide','How to use')+btn('jr-compare','Compare decisions')+btn('jr-export','Export all CSV')+btn('jr-grid','Open charts','btn-primary')+'</div>'+
        '<div id="jr-help" hidden><b>1 · Choose a pair</b><span>Pick a stock you prioritised and one you passed on from the same scan. Use K on a chart or right-click a Matrix stock.</span>'+
        '<b>2 · Write before looking ahead</b><span>Choose Priority, Watching or Passed. Note the pattern, what would confirm it and what would prove you wrong.</span>'+
        '<b>3 · Review after 5, 10 and 20 sessions</b><span>Compare decisions, then use Replay to revisit a surprise. Keep your original decision and append what you learned.</span></div>'+
        '<div class="lab-tools"><div class="seg" id="jr-status">'+['Active',...states,'All'].map(s=>'<button data-status="'+s+'">'+s+'</button>').join('')+'</div>'+
        '<select aria-label="Observation source" id="jr-origin">'+options([['','All sources'],['Review','Live review'],['Replay','Replay']],origin)+'</select>'+
        '<label class="find">'+icon('search')+'<input id="jr-find" placeholder="Symbol, setup or note"></label><div class="lab-spacer"></div><span id="jr-count"></span></div>'+
        '<div id="jr-compare-table" hidden></div><div id="jr-summary"></div><div class="table-scroll"><table class="matrix entries"><thead><tr>'+['Stock','As of','Decision','Observations','RS','Days','+5D','+10D','+20D','High','Low','Latest',''].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody id="jr-body"></tbody></table><div id="jr-empty"></div></div>'+
        '<div class="lab-foot">Days count subsequent sessions. High and low exclude the recorded day. A dash means insufficient data. Returns are observations, before costs.</div>';
      $('jr-help').hidden=!!journalRows.length;
      $('jr-guide').onclick=()=>{ $('jr-help').hidden=!$('jr-help').hidden; };
      $('jr-compare').onclick=()=>{
        const table=$('jr-compare-table');
        table.hidden=!table.hidden;
        $('jr-compare').classList.toggle('btn-primary',!table.hidden);
        if(!table.hidden)$('jr-help').hidden=true;
        drawJournal();
      };
      $('jr-export').disabled=!journalRows.length;
      $('jr-export').onclick=exportJournal;
      $('jr-origin').onchange=e=>{origin=e.target.value;drawJournal();};
      $('jr-find').oninput=drawJournal;
      $('jr-status').onclick=e=>{if(e.target.dataset.status){status=e.target.dataset.status;drawJournal();}};
      drawJournal();
    }catch(e){if(token===seq)journal.innerHTML=hint(e.message);}
  }
  function drawJournal() {
    const q=$('jr-find').value.toLowerCase().trim();
    const matching=journalRows.filter(r=>(!origin || r.source===origin) &&
      (r.tv+' '+r.note+' '+Object.keys(r.setups).map(label).join(' ')).toLowerCase().includes(q));
    const active=matching.filter(r=>status==='All'||(status==='Active'?states.slice(0,2).includes(r.status):r.status===status));
    const compare=$('jr-compare-table');
    if(!compare.hidden) compare.innerHTML=compareDecisions(matching);
    $('jr-summary').hidden=!compare.hidden||!active.length;
    journal.querySelector('.entries').hidden=!active.length;
    journal.querySelectorAll('[data-status]').forEach(el=>el.classList.toggle('on',el.dataset.status===status));
    $('jr-count').textContent=active.length+(active.length===1?' record':' records');
    $('jr-summary').innerHTML=[5,10,20].map((n,i)=>{
      const {n:m,median,positive}=outcomes(active,i);
      return '<div><small>'+n+' sessions &nbsp; / &nbsp; Median</small><strong class="'+color(median)+'">'+fpct(median)+'</strong><span>'+positive+' of '+m+' positive</span></div>';
    }).join('');
    $('jr-grid').disabled=!active.length;
    $('jr-grid').onclick=()=>charts([...new Set(active.map(r=>r.tv))].map(tv=>({tv})),null,'Journal / '+status);
    $('jr-body').innerHTML=active.map((r,i)=>
      '<tr><td><b>'+esc(symbol(r.tv))+'</b><small>'+money(r.price)+'</small></td><td>'+esc(r.day)+'<small>'+esc(r.source)+'</small></td><td><b>'+esc(r.status)+'</b></td><td><div class="jr-note">'+esc(r.note||'')+'</div><small>'+esc(Object.keys(r.setups).map(label).join(' / ')||'No setup')+'</small></td>'+
      '<td>'+(r.rs==null?'-':r.rs+'<small>'+esc(r.rs_period||'12M')+'</small>')+'</td><td>'+(r.age??'-')+'</td>'+
      [...(r.forward||[null,null,null]),r.high,r.low,r.change].map(x=>'<td class="'+color(x)+'" title="Through '+esc(r.until)+'">'+fpct(x)+'</td>').join('')+
      '<td><button class="btn" data-edit="'+i+'">Edit</button> <button class="btn" data-play="'+i+'">Replay</button></td></tr>').join('');
    $('jr-empty').innerHTML=active.length?'':hint(journalRows.length?'No observations in this view. Select All or clear the search.':'Press K over a chart or use Record on Radar to start your journal.')+btn('jr-radar','Open Radar','btn-primary');
    if($('jr-radar')) $('jr-radar').onclick=()=>host.switchTab('radar');
    $('jr-body').onclick=e=>{
      const d=e.target.dataset;
      if(d.edit!=null) note(active[d.edit]);
      if(d.play!=null) {const r=active[d.play];replay(r.tv,r.day);}
    };
  }
  function show(tab) {
    view=tab; ++seq;
    disposeDetail();
    if(tab==='radar') {previews.clear();loadRadar();}
    if(tab==='journal') loadJournal();
  }
  return {show,key,note,replay,charts,refreshMemberships(){if(source.length&&$('rad-groups'))refresh();}};
};

