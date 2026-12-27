// node --test tests/leadership.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const {pockets,markets} = require('../static/leadership.js');

function group(n,current,prior) {
  return {n,common:n,hits:Array(current),current,prior};
}
test('strong, accelerating and entering are independent signals',()=>{
  const realty=group(15,6,4),health=group(76,27,23),small=group(5,2,0);
  pockets([realty,health,small],.16,5,.01);
  assert.ok(realty.leader && realty.rising);
  assert.ok(health.leader && health.rising);
  assert.ok(!small.leader && !small.rising);
  pockets([realty],.16,5,.12);
  assert.equal(realty.rising,false);
});
test('ties share rank, filters do not manufacture new entrants',()=>{
  const groups=[9,8,7,6,5,4,3].map(n=>group(10,n,n));
  groups[5]=group(10,6,4);
  pockets(groups,.16,5,.01);
  assert.equal(groups[5].rank,4);
  assert.ok(groups[5].entry);
  groups[0].prior=groups[1].prior=null;
  pockets(groups,.16,5,.01);
  assert.equal(groups[5].entry,false);
});
test('a market comparison only reads the chosen date and earlier endpoints',()=>{
  const groups=[7,6,5,4,3,2,1].map(n=>({a:n,b:n}));
  groups[6].b=9;
  const ret=(g,i,j)=>{assert.equal(j-i,21);return j===30?g.b:g.a;};
  markets(groups,{a:0,b:1},30,21,ret);
  assert.ok(groups[6].leader && groups[6].entry && groups[6].rising);
  groups[6].a=null;
  markets(groups,{a:0,b:1},30,21,ret);
  assert.equal(groups[6].entry,false);
  assert.equal(groups[6].rising,false);
});

const {leaders}=require('../static/leadership.js');
function series(name,week,month,priorWeek,priorMonth){
  const values=Array(27).fill(100);
  values[21]=100/(1+week/100);
  values[5]=100/(1+month/100);
  values[16]=values[21]/(1+priorWeek/100);
  values[0]=values[21]/(1+priorMonth/100);
  return {name,tv:name,values};
}
test('Overview scores both return ranks equally, and movement compares like periods',()=>{
  const groups=[series('A',10,1,8,8),series('B',9,9,1,1),series('C',2,3,5,5)];
  assert.equal(leaders(groups,26,'week').top[0].name,'A');
  const best=leaders(groups,26).top[0];
  assert.deepEqual([best.name,best.weekRank,best.monthRank,best.was,best.rank],['B',2,1,3,1]);
  assert.equal(leaders(groups,26,'up').top[0].gain,2);
  assert.equal(leaders(groups,26,'down').top[0].name,'A');
});
test('Overview excludes missing endpoints and suppresses moves with poor overlap',()=>{
  const groups=Array.from({length:7},(_,i)=>series(String(i),i,i,7-i,7-i));
  groups[0].values[5]=null;
  groups[1].values[0]=groups[2].values[0]=null;
  assert.equal(leaders(groups,26,'week').count,7);
  assert.equal(leaders(groups,26).count,6);
  assert.equal(leaders(groups,26).top.length,5);
  assert.deepEqual(leaders(groups,26,'up').top,[]);
});

test('weekly and monthly shifts use the same rolling window through the replay date',()=>{
  const a=Array(50).fill(100),b=a.slice();
  a[24]=110; b[24]=105;
  a[40]=105; b[40]=110;
  a[45]=120; b[45]=115;
  a[49]=1; b[49]=500;
  const groups=[a,b].map(values=>({values}));
  const ret=(g,i,j)=>{assert.ok(j<=45);return g.values[i]>0?g.values[j]/g.values[i]-1:null;};
  markets(groups,groups[0],45,5,ret);
  assert.deepEqual(groups.map(g=>g.gain),[1,-1]);
  markets(groups,groups[0],45,5,ret,21);
  assert.deepEqual(groups.map(g=>g.gain),[0,0]);
  markets(groups,groups[0],24,5,ret,21);
  assert.equal(groups[0].rank,1);
  assert.equal(groups[0].gain,null);
});
