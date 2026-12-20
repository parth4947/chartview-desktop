const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');

const window = {};
runInNewContext(readFileSync(require.resolve('../static/research.js'),'utf8'),{window});
const render = window.replaySeries;

function recorder(){
  const calls=[];
  return {
    calls,
    setData(rows){calls.push(['replace',rows]);},
    update(row){calls.push(['update',row]);}
  };
}

test('forming bars and appends update in place, unchanged frames are skipped',()=>{
  const s=recorder(), first={time:'2026-10-01',value:10};
  const second={time:'2026-10-02',value:20};
  render(s,[first]);
  render(s,[{...first}]);
  render(s,[first,second]);
  render(s,[first,{...second,value:22}]);
  assert.deepEqual(s.calls.map(c=>c[0]),['replace','update','update']);
  assert.equal(s.calls.at(-1)[1].value,22);
});

test('rewind, shifted windows and historical colour changes replace the full series',()=>{
  const s=recorder();
  const a={time:'2026-10-01',value:1}, b={time:'2026-10-02',value:2}, c={time:'2026-10-03',value:3};
  render(s,[a,b]);
  render(s,[b,c]);
  render(s,[a,b]);
  render(s,[{...a,color:'red'},b]);
  render(s,[a]);
  assert.deepEqual(s.calls.map(c=>c[0]),Array(5).fill('replace'));
});

test('clearing a hidden series and leaving replay invalidate the previous frame',()=>{
  const s=recorder(), t=recorder(), points=[{time:'2026-10-01',value:1}];
  render(s,points);
  render(t,points);
  render(s,[]);
  render(s,points);
  render(s,points,false);
  render(s,points);
  assert.equal(s.calls.length,5);
  assert.equal(t.calls.length,1);
});
