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
