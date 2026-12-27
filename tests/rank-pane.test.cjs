const test=require('node:test');
const assert=require('node:assert/strict');
const {sample,level,crossing}=require('../static/rank-pane.js');

test('rank scale emphasizes the top fifth and treats 80 as strong',()=>{
  assert.deepEqual([0,60,80,100].map(level),[0,20,50,100]);
  assert.deepEqual([[79,80],[80,79],[80,81],[null,90],[99,null],[81,80]].map(p=>crossing(...p)),[1,-1,0,0,0,0]);
});

test('weekly ranks stop at the replay date even when Forward reveals Friday',()=>{
  const rows=[['2026-12-11',58,79],['2026-12-14',63,80],['2026-12-15',65,82],['2026-12-17',75,96],['2026-12-18',81,91],['2026-12-21',88,88]];
  const bars=[['2026-12-07'],['2026-12-14'],['2026-12-18'],['2026-12-21']];
  assert.deepEqual(sample(rows,bars,1,'2026-12-15'),[rows[0],rows[2],rows[4],rows[5]]);
  assert.deepEqual(sample(rows,bars.slice(0,2),1,'2026-12-15'),[rows[0],rows[2]]);
});
