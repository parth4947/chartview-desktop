const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {validClick,chooseTab,destination,switchChart}=require('../tradingview-link/worker.js');
const createLink=require('../static/tradingview.js');
const msg={symbol:'NSE:M&M',interval:'1W',style:'8',background:false};
const sender={url:'http://127.0.0.1:8765/',frameId:0};
const url='https://www.tradingview.com/chart/example/';

test('foreground and background clicks share one tab across markets even after a burst of requests',async()=>{
  let listener;
  const tabs=[],focus=[],requests=[];
  const chrome={
    runtime:{onMessage:{addListener:fn=>listener=fn}},
    tabs:{
      query:async()=>tabs,
      get:async id=>tabs.find(t=>t.id===id),
      create:async args=>{const tab={...args,id:51,windowId:14};tabs.push(tab);return tab;},
      update:async (id,changes)=>{assert.equal(id,51);assert.equal(changes.active,true);assert.ok(!changes.url);}
    },
    windows:{update:async id=>focus.push(id)},
    scripting:{executeScript:async options=>{
      assert.equal(options.target.tabId,51);
      requests.push(options.args.join('|'));
      return [{result:'ok'}];
    }}
  };
  runInNewContext(readFileSync(require.resolve('../tradingview-link/worker.js'),'utf8'),{chrome,URL});
  const send=(symbol,background=false)=>new Promise(resolve=>listener({...msg,symbol,background},sender,resolve));
  await send('NSE:M&M');
  await send('NASDAQ:NVDA',true);
  assert.deepEqual(focus,[]);
  await Promise.all([send('NSE:PARAS'),send('NSE:DATAPATTNS')]);
  assert.equal(tabs.length,1);
  assert.deepEqual(focus,[14]);
  assert.deepEqual(requests,['NSE:M&M|1W|8','NASDAQ:NVDA|1W|8','NSE:DATAPATTNS|1W|8']);
});

test('accept only top-level local Chartview exchanges, styles and intervals',()=>{
  for(const symbol of ['NSE:M&M','NASDAQ:NVDA','NYSE:BRK.B','BSE:500325','NSE:BAJAJ-AUTO'])
    assert.ok(validClick({...msg,symbol},sender));
  assert.ok(validClick(msg,{...sender,url:'http://localhost:8766/'}));
  for(const change of [{symbol:'IDX:GROUP'},{symbol:'NSE:X?foo'},{symbol:'NSE:X+NSE:Y'},{interval:'45'},{style:'9'}])
    assert.equal(validClick({...msg,...change},sender),false);
  for(const change of [{frameId:1},{url:'http://localhost:8767/'},{url:'https://localhost:8765/'},{url:'http://127.0.0.1:8765.evil/'}])
    assert.equal(validClick(msg,{...sender,...change}),false);
});

test('select the most recent chart and preserve its layout and encoded ticker',()=>{
  const a={url,lastAccessed:5},b={url:'https://in.tradingview.com/chart/other/',lastAccessed:8};
  const invalid=[{url:'https://www.tradingview.com/symbols/NVDA/'},{url:'https://evil.tradingview.com/chart/'},
    {url:'https://www.tradingview.com.evil/chart/'},{url,pendingUrl:'https://example.org/'}];
  assert.equal(chooseTab(invalid),undefined);
  assert.equal(chooseTab([...invalid,a,b]),b);
  const link=new URL(destination(url+'?theme=dark',msg));
  assert.equal(link.pathname,'/chart/example/');
  assert.equal(link.searchParams.get('theme'),'dark');
  assert.equal(link.searchParams.get('symbol'),'NSE:M&M');
  assert.equal(link.searchParams.get('interval'),'1W');
  assert.equal(link.searchParams.get('style'),'8');
});

test('switch the warm chart in place, skipping unchanged settings',async()=>{
  const calls=[];
  let sym='NASDAQ:NVDA',tf='D',style=1;
  const chart={symbol:()=>sym,resolution:()=>tf,chartType:()=>style,
    setSymbol(s){calls.push(s);sym=s;},setResolution(t){calls.push(t);tf=t;},
    setChartType(n){calls.push(n);style=n;}};
  const ctx={window:{TradingViewApi:{_activeChartWidgetWV:{value:()=>chart}}},location:{pathname:'/chart/example/'}};
  const change=runInNewContext('('+switchChart.toString()+')',ctx);
  assert.equal(await change(msg.symbol,'1D',1),'ok');
  assert.deepEqual(calls,[msg.symbol]);
  assert.equal(await change(msg.symbol,'3M',8),'ok');
  assert.deepEqual(calls,[msg.symbol,'3M',8]);
  ctx.window.TradingViewApi={activeChart:()=>chart};
  assert.equal(await change('NYSE:BRK.B','1M',2),'ok');
  assert.deepEqual(calls.slice(-3),['NYSE:BRK.B','1M',2]);
  ctx.window.TradingViewApi=null;
  assert.equal(await change(msg.symbol,'1W',8),'waiting');
  ctx.location.pathname='/symbols/NVDA/';
  assert.equal(await change(msg.symbol,'1W',8),'left');
});

test('real clicks only, Shift stays in the background and modifiers are left to Chartview',()=>{
  const listeners={},sent=[];
  const window={addEventListener:(k,v)=>listeners[k]=v};
  window.top=window;
  const ctx={window,document:{title:'Chartview | India',addEventListener:()=>{}},
    location:{origin:'http://localhost:8766'},chrome:{runtime:{id:'local',sendMessage:async m=>{sent.push(m);return {};}}}};
  runInNewContext(readFileSync(require.resolve('../tradingview-link/click.js'),'utf8'),ctx);
  let count=0;
  const click={button:0,isTrusted:true,target:{closest:()=>({dataset:{cvTv:msg.symbol,cvTf:'1W',cvStyle:'8'}})},
    preventDefault:()=>count++};
  for(const change of [{isTrusted:false},{ctrlKey:true},{altKey:true},{button:1},{target:{closest:()=>null}}])
    listeners.click({...click,...change});
  assert.equal(count,0);
  listeners.click({...click,shiftKey:true});
  assert.equal(count,1);
  assert.equal(sent[0].background,true);
  assert.equal(sent[0].symbol,msg.symbol);
});

test('links follow the visible panel and changing Tracker controls, leaving groups local',()=>{
  const listeners={},opened=[];
  const create=runInNewContext('('+createLink.toString()+')',{
    document:{addEventListener:(k,v)=>listeners[k]=v},
    window:{open:(...args)=>{opened.push(args);return {focus(){}};}}
  });
  const tv=create({settings:()=>({tf:'W',type:'ha'}),stockLabel:(tv,name)=>name,toast(){}});
  assert.equal(tv.link('IDX:IND_A','Group'),'Group');
  assert.match(tv.link('NSE:M&M','M'),/NSE%3AM%26M&amp;interval=1W&amp;style=8/);
  assert.match(tv.link('NYSE:X','X','Q','l'),/data-cv-tf="3M" data-cv-style="2"/);
  assert.match(tv.link('NYSE:X','X','M','c',true),/^<span /);
  const target={tagName:'A',dataset:{cvTv:'NSE:X'},closest:selector=>selector==='[data-cv-tv]'?target:null};
  tv.refresh({querySelectorAll:()=>[target]},'D','c');
  assert.equal(target.dataset.cvTf,'1D');
  assert.equal(target.dataset.cvStyle,1);
  const click={target,button:0,preventDefault(){},stopPropagation(){}};
  listeners.click({...click,defaultPrevented:true});
  assert.equal(opened.length,0);
  listeners.click(click);
  listeners.click(click);
  assert.equal(opened[0][1],'ChartviewTradingView');
  assert.equal(opened[1][1],opened[0][1]);
});
