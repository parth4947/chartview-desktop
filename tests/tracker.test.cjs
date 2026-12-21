const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build,compare}=require('../static/tracker.js');

test('rank by period and keep daily changes, flats and unpriced members separate',()=>{
  const data={groups:[{tv:'sector',name:'Sector',values:[100,120,110]}]};
  const daily={members:{sector:['A','B','C','D','E']},prices:{
    A:[98,99,91],B:[120,110,78],C:[10,10,54],D:[null,8,12]
  }};
  const period={prices:{A:[100,99],B:[100,110],C:[10,10],D:[null,8]}};
  const [g]=build(data,daily,period,2);
  assert.equal(g.move.toFixed(1),'10.0');
  assert.deepEqual([g.up,g.down,g.valid,g.breadth],[1,1,3,1/3]);
  assert.equal(g.stocks.length,5);
  assert.equal(g.stocks[0].rs,91);
  assert.equal(g.stocks[3].today,null);
  assert.equal(g.stocks[4].move,null);
  assert.equal(g.stocks.sort(compare(['move',-1]))[0].tv,'B');
  assert.equal(g.stocks.sort(compare(['today',-1]))[0].tv,'A');
  assert.equal(g.stocks.sort(compare(['move',1]))[0].tv,'A');
});

test('a group with no eligible members keeps its own return',()=>{
  const data={groups:[{tv:'g',values:[10,9]}]};
  const [g]=build(data,{members:{}},{},1);
  assert.equal(g.move.toFixed(1),'-10.0');
  assert.equal(g.breadth,null);
  assert.deepEqual(g.stocks,[]);
});
