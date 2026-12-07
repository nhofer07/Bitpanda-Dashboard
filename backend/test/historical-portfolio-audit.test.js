import { test } from 'node:test'; import assert from 'node:assert/strict';
import { suspiciousPortfolioPoints, historicalHoldings, auditHistoricalPortfolio } from '../historical-portfolio-audit.js';
const DAY=86400000, base=Date.parse('2026-01-01T00:00:00Z');
const points=[3400,3390,4700,3410,3420].map((value,i)=>({time:base+i*2*DAY,value}));
const ledger=[{walletId:'wallet',unitId:'asset',symbol:'TEST',name:'Test',date:'2025-12-01T00:00:00Z',order:1,balanceAfter:10,delta:10,wallet:'shared-default',balanceCheck:'matched'}];
test('isolated daily spikes trigger review; cashflows and sustained moves do not',()=>{
 assert.equal(suspiciousPortfolioPoints(points).length,1);
 assert.equal(suspiciousPortfolioPoints(points,[{time:points[2].time,signedAmount:1300}]).length,0);
 assert.equal(suspiciousPortfolioPoints([3400,4700,4700,4710].map((value,i)=>({time:base+i*DAY,value}))).length,0);
 assert.equal(suspiciousPortfolioPoints(points.map(p=>({...p,time:base+(p.time-base)/24}))).length,0);
});
test('month detection flags a six-hour dip while preserving a sustained move and bookings', () => {
 const month = [3966, 3560, 3994, 3984].map((value, i) => ({ time: base + i * DAY / 4, value }));
 const options = { includeIntraday: true };
 assert.deepEqual(suspiciousPortfolioPoints(month, [], options), [
  {time: month[1].time, closeTime: month[2].time, originalValue: 3560}
 ]);
 const withdrawal = {time: month[1].time + 60_000, signedAmount: -406};
 assert.deepEqual(suspiciousPortfolioPoints(month, [withdrawal], options), []);
 const sustained = month.map((point, i) => i > 0 ? { ...point, value: 3560 } : point);
 assert.deepEqual(suspiciousPortfolioPoints(sustained, [], options), []);
});
test('wallet balances are not double-counted and incomplete histories remain unknown',()=>{
 const moves=[...ledger,{...ledger[0],id:'transfer',date:'2026-01-02T00:00:00Z',balanceAfter:0,delta:-10},{...ledger[0],walletId:'staking',date:'2026-01-02T00:00:00Z',balanceAfter:10,delta:10}];
 assert.equal(historicalHoldings(moves,base+2*DAY).holdings[0].quantity,10);
 assert.equal(historicalHoldings([{...ledger[0],delta:2}],base).available,false);
 assert.equal(historicalHoldings([{...ledger[0],isDebt:true}],base).available,false);
});
test('full independent valuation contradicts a spike without changing the raw series',async()=>{
 const snapshots=points.map(p=>({createdAt:new Date(p.time).toISOString(),totalValue:p.value}));
 const r=await auditHistoricalPortfolio({snapshots,ledger,loadedAt:'2026-02-01T00:00:00Z',loadPrices:async()=>({currency:'EUR',source:'test',history:[{date:'2026-01-06T00:00:00Z',close:340}]})});
 assert.equal(r.checks[0].status,'contradicted');assert.equal(r.checks[0].reconstructedValue,3400);assert.equal(snapshots[2].totalValue,4700);
});
test('missing, stale or future prices never certify a correction',async()=>{
 for(const date of ['2025-12-01T00:00:00Z','2026-01-08T00:00:00Z']){
  const r=await auditHistoricalPortfolio({snapshots:points.map(p=>({createdAt:new Date(p.time).toISOString(),totalValue:p.value})),ledger,loadedAt:'2026-02-01T00:00:00Z',loadPrices:async()=>({currency:'EUR',history:[{date,close:340}]})});
  assert.equal(r.checks[0].status,'unverified');assert.equal(r.checks[0].reconstructedValue,null);
 }
});

test('flags the August and September year-feed reversals even below the old 20 percent threshold', () => {
 for (const [date,values] of [
  ['2026-08-02T00:00:00Z',[2274.66,3448,2652.37]],
  ['2026-08-10T00:00:00Z',[2442.98,2756.39,2466.67]],
  ['2026-09-09T00:00:00Z',[3829.06,2890.58,3534.4]]
 ]) {
  const time=Date.parse(date);
  const series=values.map((value,i)=>({time:time+(i-1)*2*DAY,value}));
  const original=structuredClone(series);
  assert.equal(suspiciousPortfolioPoints(series)[0]?.time,time);
  assert.deepEqual(series,original);
  assert.equal(suspiciousPortfolioPoints(series,[{time,signedAmount:1000}]).length,0);
 }
 assert.equal(suspiciousPortfolioPoints([3000,2750,2740].map((value,i)=>({time:base+i*2*DAY,value}))).length,0);
});

test('all-point audit checks ordinary and sustained values, counts booking costs without subtracting twice',async()=>{
 const snapshots=[1000,1600,1600,1000].map((totalValue,i)=>({createdAt:new Date(base+i*2*DAY).toISOString(),totalValue}));
 const book=[{walletId:'eur',unitId:'eur',symbol:'EUR',date:'2025-12-01T00:00Z',balanceAfter:1000,delta:1000,operationType:'deposit'},
 {walletId:'eur',unitId:'eur',symbol:'EUR',date:'2025-12-02T00:00Z',balanceAfter:990,delta:-10,feeAmount:10,operationType:'buy',balanceCheck:'matched'},
 {walletId:'eur',unitId:'eur',symbol:'EUR',date:'2025-12-03T00:00Z',balanceAfter:980,delta:-10,operationType:'securities_tax_debt_settlement',balanceCheck:'matched'}];
 const r=await auditHistoricalPortfolio({snapshots,ledger:book,loadedAt:'2026-02-01T00:00Z',checkAll:true,loadPrices:async()=>{throw Error('EUR needs no price')}});
 assert.equal(r.checks.length,3);assert.equal(r.checks[0].reconstructedValue,980);
 assert.equal(r.summary.confirmed,1);assert.equal(r.summary.contradicted,2);
 assert.equal(r.summary.activity.fees,1);assert.equal(r.summary.activity.taxes,1);
});
test('future wallets cannot invalidate a prior complete balance; unknown opening balances stay unverified',async()=>{
 const book=[{walletId:'eur',unitId:'eur',symbol:'EUR',date:'2025-12-01T00:00Z',balanceAfter:1000,delta:1000},
 {walletId:'future',unitId:'asset',symbol:'TEST',date:'2026-02-01T00:00Z',balanceAfter:10,delta:1}];
 assert.equal(historicalHoldings(book,base).available,true);
 const r=await auditHistoricalPortfolio({snapshots:points.map(p=>({createdAt:new Date(p.time).toISOString(),totalValue:p.value})),ledger:[{...book[0],delta:1}],loadedAt:'2026-02-01T00:00Z',checkAll:true,loadPrices:async()=>null});
 assert.equal(r.summary.unverified,4);assert.equal(r.summary.confirmed,0);assert.equal(r.summary.contradicted,0);
});
