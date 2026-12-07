import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcilePortfolioHistory, comparePortfolioHistory, preferFinerPortfolioHistory, extendPortfolioHistory } from '../src/components/reconcilePortfolioHistory.js';
const start = Date.parse('2026-10-21T00:00:00Z'), hour = 3600_000;
const points = [3309.36, 3521.21, 3319.81, 3304.28].map((value, i) => ({time: start + i * 6 * hour, value}));
const local = [{time: start + 12 * hour - 60_000, value: 3315}, {time: start + 12 * hour + 60_000, value: 3316}];
const end = new Date(start + 24 * hour).toISOString();
test('corrects a deposit bucket only when independent post-deposit readings confirm its close', () => {
  const weekly = [1000, 1000, 1200, 1200].map((value, i) => ({ time: start + i * hour, value }));
  const deposit = [{ time: start + 1.5 * hour, signedAmount: 200 }];
  const readings = [
    { time: start + 2 * hour - 60_000, value: 1200 },
    { time: start + 2 * hour + 60_000, value: 1200 }
  ];
  const coverage = new Date(start + 4 * hour).toISOString();
  const result = reconcilePortfolioHistory(weekly, readings, deposit, coverage);
  assert.equal(result.corrections.length, 1);
  assert.equal(result.points[1].value, 1200);
  assert.equal(weekly[1].value, 1000);
  assert.equal(reconcilePortfolioHistory(weekly, readings.slice(1), deposit, coverage).corrections.length, 0);
  assert.equal(reconcilePortfolioHistory(weekly, readings, [{ ...deposit[0], time: start + 2 * hour }], coverage).corrections.length, 0);
});
test('corrects an isolated API spike against independent bucket-close readings, preserving originals', () => {
  const original = structuredClone(points);
  const result = reconcilePortfolioHistory(points, local, [], end);
  assert.equal(result.corrections.length, 1);
  assert.equal(result.points[1].value, 3315);
  assert.equal(result.points[1].correction.originalValue, 3521.21);
  assert.deepEqual(points, original);
});
test('supports downward anomalies and never replaces genuine movements confirmed locally', () => {
  const dip = points.map((p,i)=>({...p,value:i===1?2900:p.value}));
  assert.equal(reconcilePortfolioHistory(dip,local,[],end).corrections.length,1);
  assert.equal(reconcilePortfolioHistory(points,local.map(p=>({...p,value:3521})),[],end).corrections.length,0);
});
test('missing, stale, reconstructed, duplicate, unstable or start-labelled evidence cannot correct', () => {
  for (const evidence of [[], local.slice(0,1), [local[0],local[0]], local.map(p=>({...p,reconstructed:true})), local.map(p=>({...p,synthetic:true})), local.map(p=>({...p,time:p.time-6*hour})), local.map((p,i)=>({...p,value:p.value+i*100})), local.map(p=>({...p,time:p.time-hour}))]) {
    assert.equal(reconcilePortfolioHistory(points,evidence,[],end).corrections.length,0);
  }
});
test('cashflows, sparse buckets, sustained changes and incomplete coverage prevent correction', () => {
  assert.equal(reconcilePortfolioHistory(points,local,[{time:start+7*hour}],end).corrections.length,0);
  assert.equal(reconcilePortfolioHistory(points.filter((_,i)=>i!==2),local,[],end).corrections.length,0);
  assert.equal(reconcilePortfolioHistory(points.map((p,i)=>({...p,value:i>1?3520:p.value})),local,[],end).corrections.length,0);
  assert.equal(reconcilePortfolioHistory(points,local,[],new Date(start+12*hour).toISOString()).corrections.length,0);
});
test('cross-range comparison aligns closes rather than start labels and cannot reject intraday peaks', () => {
  const fine = Array.from({length:9},(_,i)=>({time:start+i*6*hour,value:i===1?3521:3300}));
  const coarse = [{time:start,value:3300},{time:start+24*hour,value:3300},{time:start+48*hour,value:3300}];
  assert.deepEqual(comparePortfolioHistory(fine,coarse),{compared:2,discrepancies:[]});
  fine[3].value=3500;
  const comparison = comparePortfolioHistory(fine,coarse);
  assert.equal(comparison.discrepancies.length,1);
  assert.equal(comparison.discrepancies[0].time,start+18*hour);
  assert.equal(comparison.discrepancies[0].closeTime,start+24*hour);
});
test('unavailable or missing comparison intervals never produce false disagreements', () => {
  assert.deepEqual(comparePortfolioHistory(points,[]),{compared:0,discrepancies:[]});
});

test('year chart uses finer observations at identical completed closes without changing coarse cadence or originals', () => {
 const coarse=[{time:start,value:4700},{time:start+2*hour,value:3400},{time:start+4*hour,value:3410}];
 const fine=[{time:start,value:3350},{time:start+hour,value:3360},{time:start+2*hour,value:3390},{time:start+3*hour,value:3405},{time:start+4*hour,value:3410}];
 const r=preferFinerPortfolioHistory(coarse,fine,new Date(start+4*hour).toISOString());
 assert.equal(r.points[0].value,3360);assert.equal(r.points[0].time,start);assert.equal(r.points[1].value,3405);assert.equal(coarse[0].value,4700);assert.equal(r.references.length,2);
 const pending=preferFinerPortfolioHistory(coarse,fine,new Date(start+hour).toISOString());assert.equal(pending.references.length,0);
 assert.deepEqual(preferFinerPortfolioHistory(coarse,coarse,end).points,coarse);
});

test('total retains older saved observations without replacing or relabelling API buckets', () => {
 const official = [{time:start,value:100}, {time:start+hour,value:110}];
 const saved = [{time:start-10*hour,value:80}, {time:start,value:99}, {time:start+2*hour,value:120}];
 const total = extendPortfolioHistory(official,saved);
 assert.equal(total[0].time,start-10*hour);
 assert.equal(total[0].savedObservation,true);
 assert.deepEqual(total.slice(1),official);
 assert.equal(official.length,2);
 assert.deepEqual(extendPortfolioHistory(official,[]),official);
 assert.deepEqual(extendPortfolioHistory([],saved),[]);
});
