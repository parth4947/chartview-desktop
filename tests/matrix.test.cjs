const test = require('node:test');
const assert = require('node:assert/strict');
const {compare,constituents,sample,rotationEnd,linePath,sparkline} = require('../static/matrix.js');

test('mini charts stay simple, flat series stay finite and overlays start at the anchor',()=>{
  assert.equal(linePath([null,2,3,null,1],i=>i,v=>v),'M1.00 2.00L2.00 3.00M4.00 1.00');
  assert.doesNotMatch(sparkline([15,15,15]),/NaN|Infinity/);
  assert.equal((sparkline([5,6,4,5]).match(/<path/g)||[]).length,1);
  assert.doesNotMatch(sparkline([5]),/<svg/);
});

test('setup charts align price and swing-high AVWAP without drawing before the anchor',()=>{
  const price=[100,90,95,99];
  const plain=sparkline(price);
  const overlay=sparkline(price,[null,null,96,98]);
  assert.equal((plain.match(/<path/g)||[]).length,1);
  assert.equal((overlay.match(/<path/g)||[]).length,2);
  assert.match(overlay,/M112\.14 15\.20L114\.00 9\.60/);
  assert.match(overlay,/stroke-dasharray/);
  assert.equal(sparkline(price,[null,null,null,null]),plain);
  assert.doesNotMatch(sparkline(price,[null,null,115,117]),/NaN|Infinity/);
});

test('short index histories fill the group preview and remain price only',()=>{
  const group=sparkline([100,90,95,99],null,true);
  assert.match(group,/M4\.00 4\.00/);
  assert.doesNotMatch(group,/stroke-dasharray/);
});

test('signal sorts prioritize matching groups without hiding or reranking others',()=>{
  const rows=[
    {rank:1,gain:null,leader:true}, {rank:2,gain:2,leader:true},
    {rank:3,gain:6,rising:true,entry:true}, {rank:7,gain:8,rising:true},
    {rank:null,gain:null}
  ].map(row=>({leader:false,rising:false,entry:false,...row}));
  const ranks=sort=>[...rows].sort(compare(sort)).map(g=>g.rank);
  assert.deepEqual(ranks('strong'),[1,2,3,7,null]);
  assert.deepEqual(ranks('weak'),[7,3,2,1,null]);
  assert.deepEqual(ranks('rising'),[7,3,1,2,null]);
  assert.deepEqual(ranks('gain'),[7,3,2,1,null]);
  assert.deepEqual(ranks('entry'),[3,1,2,7,null]);
  assert.deepEqual(ranks('leader'),[1,2,3,7,null]);
});

test('missing prices, true zero and benchmark-relative values remain distinct',()=>{
  const prices={A:[100,125],B:[null,102],C:[50,50]};
  const symbols=['Z','C','B','A'];
  const stocks=constituents(symbols,prices,true,10);
  assert.deepEqual(stocks.map(x=>[x.tv,x.value,x.local]),[
    ['A',15,true],['C',-10,true],['B',null,true],['Z',null,false]
  ]);
  assert.equal(stocks[1].ret,0);
  assert.ok(constituents(symbols,prices,true,null).every(r=>r.value===null));
  assert.deepEqual(sample(stocks,8),[stocks[0],stocks[1],null]);
});

test('collapsed rows show consecutive leaders with expansion at the end',()=>{
  const valid=[8,7,6,5,4,3,2,1,0,-5].map(ret=>({ret}));
  assert.deepEqual(sample([...valid,{ret:null}],6).map(r=>r?.ret??null),[8,7,6,5,4,null]);
  assert.deepEqual(sample(valid.map(({ret})=>({ret:ret-10})),4).map(r=>r?.ret??null),[-2,-3,-4,null]);
  assert.deepEqual(sample(valid,10),valid);
  assert.deepEqual(sample([],10),[]);
});

test('rotation previews respect the daily session and the selected trading week',()=>{
  assert.equal(rotationEnd('2026-12-14','D','2026-12-18'),'2026-12-14');
  assert.equal(rotationEnd('2026-12-14','W','2026-12-18'),'2026-12-18');
  assert.equal(rotationEnd('2026-12-08','W','2026-12-18'),'2026-12-13');
  assert.equal(rotationEnd('2026-12-28','W','2027-01-08'),'2027-01-03');
});
