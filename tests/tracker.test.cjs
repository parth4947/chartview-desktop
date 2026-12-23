const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build,compare,sessionIndex,leaderClass,rankView}=require('../static/tracker.js');
const rs=require('../static/rs.js');

test('every fresh RS picker defaults to 3M without changing the annual or monthly fields',()=>{
  const ranks=rs.values({rs:92,rs3m:74,rs1m:81});
  assert.equal(ranks[rs.initial],74);
  assert.match(rs.picker('test',0),/selected>RS 12M/);
  assert.match(rs.picker('test',2),/selected>RS 1M/);
  assert.match(rs.picker('test'),/selected>RS 3M/);
  assert.equal(rs.values({rs:99})[rs.initial],undefined);
});

test('RS colour follows the selected dated rank even in return order',()=>{
  const daily={members:{g:['A','B','C']},prices:{A:[10,11,99],B:[10,9,1],C:[10,10,98]},
    ranks:{A:[79,80,95],B:[80,79,50]}};
  const [g]=build({groups:[{tv:'g',values:[100,102]}]},daily,daily,1);
  g.stocks.sort(compare(['today',-1]));
  const highlighted=i=>g.stocks.filter(s=>leaderClass(s.ranks[i])).map(s=>s.tv);
  assert.deepEqual(highlighted(0),['B']);
  assert.deepEqual(highlighted(1),['A']);
  assert.deepEqual(highlighted(2),['A']);
  assert.equal(leaderClass(null),'');
});

test('Tracker keeps RS periods in order, hides comparisons independently and marks each rank at 80 or higher',()=>{
  const view=rankView(rs.initial,[],['rs',-1]);
  assert.match(view.cells(),/>12M<.*>3M ↓<.*>1M</);
  assert.match(view.cells([80,77,94]),/tr-side tr-strong">80<.*tr-main">77<.*tr-side tr-strong">94</);
  assert.match(view.cells([79,80,80]),/tr-side">79<.*tr-main tr-strong">80<.*tr-side tr-strong">80</);
  assert.match(rankView(0,[2],['move',1]).cells([91,null,84]),/tr-main tr-strong">91<.*tr-side">—<\/span><\/span>$/);
  assert.doesNotMatch(rankView(1,[0],['rs',1]).cells(),/12M/);
  const single=rankView(2,[0,1,2],['rs',1]);
  assert.equal(single.extra,0);
  assert.match(single.cells(),/tr-main">1M ↑</);
});

test('rank by period and keep daily changes, flats and unpriced members separate',()=>{
  const data={groups:[{tv:'sector',name:'Sector',values:[100,120,110]}]};
  const daily={members:{sector:['A','B','C','D','E']},prices:{
    A:[98,99,91],B:[120,110,78],C:[10,10,54],D:[null,8,12]
  }};
  const period={prices:{A:[100,99],B:[100,110],C:[10,10],D:[null,8]}};
  const [g]=build(data,daily,period,2);
  assert.equal(g.move.toFixed(1),'10.0');
  assert.equal(g.today.toFixed(1),'-8.3');
  assert.deepEqual([g.up,g.down,g.valid,g.breadth],[1,1,3,1/3]);
  assert.equal(g.stocks.length,5);
  assert.equal(g.stocks[0].rs,91);
  assert.equal(g.stocks[3].today,null);
  assert.equal(g.stocks[4].move,null);
  assert.equal(g.stocks.sort(compare(['move',-1]))[0].tv,'B');
  assert.equal(g.stocks.sort(compare(['today',-1]))[0].tv,'A');
  assert.equal(g.stocks.sort(compare(['move',1]))[0].tv,'A');
});

test('replay uses the same cut-off for group moves and dated ranks, never the live rating',()=>{
  const data={groups:[{tv:'A',name:'First',values:[100,110,105,900]},
                      {tv:'B',name:'Second',values:[100,90,99,50]}]};
  const daily={members:{A:['X'],B:['Y']},prices:{X:[12,10,90],Y:[9,10,95]},ranks:{X:[45,73,86]}};
  const window={prices:{X:[8,10],Y:[10,10]}};
  const groups=build(data,daily,window,2,2);
  assert.equal(groups[0].move.toFixed(1),'5.0');
  assert.equal(groups[0].today.toFixed(1),'-4.5');
  assert.deepEqual(groups[0].stocks[0].ranks,[45,73,86]);
  assert.match(rankView(1,[],['rs',-1]).cells(groups[0].stocks[0].ranks),/>45<.*>73<.*tr-side tr-strong">86</);
  assert.equal(groups[0].stocks[0].rs,73);
  assert.equal(groups[1].stocks[0].rs,undefined);
  assert.equal(groups.sort(compare(['today',-1]))[0].tv,'B');
  assert.equal(groups.sort(compare(['move',-1]))[0].tv,'A');
});

test('tracker opens on latest and uses prior session for weekends, with a daily baseline',()=>{
  const dates=['2026-12-17','2026-12-18','2026-12-21'];
  assert.equal(sessionIndex(dates),2);
  assert.equal(sessionIndex(dates,'2026-12-20'),1);
  assert.equal(sessionIndex(dates,'2026-12-16'),1);
});

test('a group with no eligible members keeps its own return',()=>{
  const data={groups:[{tv:'g',values:[10,9]}]};
  const [g]=build(data,{members:{}},{},1);
  assert.equal(g.move.toFixed(1),'-10.0');
  assert.equal(g.breadth,null);
  assert.deepEqual(g.stocks,[]);
});
