import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyPortfolio } from '../daily-portfolio.js';
import { compactWidgetData } from '../widget-data.js';

function fixture(start='2026-10-27T23:00:00Z', duration=24) {
 const midnight=Date.parse(start), now=midnight+duration*3600_000-60_000;
 const points=Array.from({length:duration*6},(_,i)=>({createdAt:new Date(midnight+(i-1)*600_000).toISOString(),totalValue:1000+i}));
 return {now,midnight,data:{loadedAt:new Date(now).toISOString(),portfolio:{totalValue:1000+points.length-1},snapshots:[],transactions:[],portfolioApiHistory:{available:true,timeframe:'DAY',loadedAt:new Date(now).toISOString(),reportedReturnPercent:99,snapshots:points}}};
}

test('one daily result feeds the cockpit, calendar and widget, ignoring rolling return',()=>{
 const {data,now,midnight}=fixture();
 const day=dailyPortfolio(data,{},now), widget=compactWidgetData(data,{},now).dashboardChart;
 assert.equal(day.first.time,midnight);
 assert.equal(day.first.value,1000);
 assert.equal(day.gain,143);
 assert.equal(day.percent,14.299999999999999);
 assert.equal(day.partial,false);
 assert.equal(widget.change,day.gain);
 assert.equal(widget.percent,day.percent);
 assert.equal(widget.calculationVersion,2);
 assert.deepEqual(widget.points,day.points.map(p=>({time:p.time/1000,value:p.adjustedValue})));
 assert.equal(day.points.at(-1).adjustedValue-day.points[0].adjustedValue,day.gain);
});

test('today uses Vienna midnight across winter, summer and 23/25-hour DST days',()=>{
 for(const [start,hours] of [['2026-10-27T23:00:00Z',24],['2026-07-27T22:00:00Z',24],['2026-03-28T23:00:00Z',23],['2026-10-24T22:00:00Z',25]]) {
  const {data,now,midnight}=fixture(start,hours), day=dailyPortfolio(data,{},now);
  assert.equal(day.first.time,midnight);
  assert.equal(day.partial,false);
  assert.equal(day.points.length,hours*6+1);
 }
});

test('cashflows are removed from their API closing bucket and percentage uses starting capital',()=>{
 const {data,now,midnight}=fixture();
 data.transactions=[{id:'deposit',attributes:{type:'deposit',in_or_out:'incoming',amount:'100',created_at:new Date(midnight+3600_000+120_000).toISOString()}}];
 data.portfolio.totalValue += 100;
 for(const p of data.portfolioApiHistory.snapshots) if(Date.parse(p.createdAt)>=midnight+3600_000) p.totalValue+=100;
 const day=dailyPortfolio(data,{},now);
 assert.equal(day.cashflow,100);
 assert.equal(day.gain,143);
 assert.equal(day.percent,day.gain/day.first.value*100);
 assert.equal(day.points.at(-1).adjustedValue-day.points[0].adjustedValue,143);
 assert.equal(dailyPortfolio(data,{deposit:'ignore'},now).gain,243);
});

test('missing midnight is partial; unavailable or yesterday-only API data never falls back to snapshots',()=>{
 const {data,now}=fixture();
 data.portfolioApiHistory.snapshots.shift();
 assert.equal(dailyPortfolio(data,{},now).partial,true);
 assert.equal(dailyPortfolio({...data,portfolioApiHistory:{available:false}}, {},now).gain,null);
 assert.equal(dailyPortfolio(data,{},now+86400_000).points.length,0);
 assert.equal(dailyPortfolio({...data,portfolioApiHistory:{...data.portfolioApiHistory,snapshots:[]}}, {},now).percent,null);
});


test('today ends at current account value, not the stale positive API close', () => {
 const { data, now, midnight } = fixture();
 data.portfolio.totalValue = 3160;
 for (const point of data.portfolioApiHistory.snapshots) point.totalValue = 3161.89 + 7.88;
 data.portfolioApiHistory.snapshots[0].totalValue = 3161.89;
 data.portfolioApiHistory.loadedAt = new Date(now - 3600000).toISOString();
 data.portfolioApiHistory.snapshots = data.portfolioApiHistory.snapshots.filter(p => Date.parse(p.createdAt) < now - 3600000);
 const day = dailyPortfolio(data, {}, now);
 assert.equal(day.first.value, 3161.89);
 assert.equal(day.last.value, 3160);
 assert.ok(Math.abs(day.gain - (-1.89)) < 1e-9);
 assert.equal(day.last.time, now);
 assert.equal(compactWidgetData(data, {}, now).dashboardChart.change, day.gain);
 const fixed = dailyPortfolio({ ...data, dailyOpenings: { [day.key]: { time: midnight, value: 3161.89, partial: false } } }, {}, now);
 assert.equal(fixed.gain, day.gain);
});

test('warned, future and older account valuations cannot replace the chart endpoint', () => {
 const { data, now } = fixture();
 const expected = dailyPortfolio(data, {}, now).gain;
 for (const changes of [
   { portfolioHistoryWarning: 'invalid valuation' },
   { loadedAt: new Date(now + 60000).toISOString() },
   { loadedAt: new Date(now - 3600000).toISOString() }
 ]) {
   assert.equal(dailyPortfolio({ ...data, ...changes, portfolio: { totalValue: 9999 } }, {}, now).gain, expected);
 }
});


test('cashflows after a stale API close are included through current valuation', () => {
 const { data, now } = fixture();
 data.portfolioApiHistory.loadedAt = new Date(now - 3600000).toISOString();
 data.portfolioApiHistory.snapshots = data.portfolioApiHistory.snapshots.filter(p => Date.parse(p.createdAt) < now - 3600000);
 data.transactions = [{ id: 'late-deposit', attributes: { type: 'deposit', in_or_out: 'incoming', amount: '200', created_at: new Date(now - 60000).toISOString() } }];
 data.portfolio.totalValue = 1200;
 const day = dailyPortfolio(data, {}, now);
 assert.equal(day.cashflow, 200);
 assert.equal(day.gain, 0);
 assert.equal(day.points.at(-1).adjustedValue - day.points[0].adjustedValue, 0);
 assert.equal(dailyPortfolio(data, { 'late-deposit': 'ignore' }, now).gain, 200);
});

test('saved snapshots align deposits and withdrawals with observed settlement, before or after booking', () => {
 for (const signed of [-200, 200]) for (const bookingMinute of [1, 4]) {
  const midnight = Date.parse('2026-11-18T23:00:00Z');
  const at = minute => new Date(midnight + minute * 60000).toISOString();
  const now = midnight + 6 * 60000;
  const data = {
   dailyOpenings: { '2026-11-19': { time: midnight, value: 3000, partial: false } },
   snapshots: Array.from({length: 7}, (_, i) => ({createdAt: at(i), totalValue: 3000 + i + (i >= 3 ? signed : 0)})),
   loadedAt: at(6), portfolio: {totalValue: 3006 + signed},
   transactions: [{id: 'booking', attributes: {type: signed > 0 ? 'deposit' : 'withdrawal', in_or_out: signed > 0 ? 'incoming' : 'outgoing', amount: '200', created_at: at(bookingMinute)}}]
  };
  const day = dailyPortfolio(data, {}, now);
  assert.equal(day.gain, 6);
  assert.equal(day.cashflow, signed);
  assert.deepEqual(day.points.map(p => p.adjustedValue), Array.from({length: 7}, (_, i) => 3000 + signed + i));
  assert.equal(day.markers[0].time, Date.parse(at(bookingMinute)));
  assert.equal(day.markers[0].chartTime, Date.parse(at(3)));
  assert.equal(data.snapshots[1].totalValue, 3001);
  assert.equal(dailyPortfolio(data, {booking: 'ignore'}, now).gain, signed + 6);
 }
});

test('booked transfer waits for wallet settlement instead of displaying a live spike', () => {
 const midnight = Date.parse('2026-11-18T23:00:00Z');
 const at = i => new Date(midnight + i * 60000).toISOString();
 const data = {dailyOpenings: {'2026-11-19': {time: midnight, value: 3000}},
  snapshots: [0,1,2].map(i => ({createdAt: at(i), totalValue: 3000+i})),
  loadedAt: at(2), portfolio: {totalValue: 3002},
  transactions: [{id:'pending',attributes:{type:'withdrawal',in_or_out:'outgoing',amount:'200',created_at:at(2)}}]};
 const pending = dailyPortfolio(data, {}, Date.parse(at(2)));
 assert.equal(pending.last.value,3001);
 assert.equal(pending.gain,1);
 assert.equal(pending.cashflow,0);
 data.snapshots.push(...[3,4].map(i=>({createdAt:at(i),totalValue:2800+i})));
 data.loadedAt=at(4); data.portfolio.totalValue=2804;
 const settled = dailyPortfolio(data,{},Date.parse(at(4)));
 assert.equal(settled.gain,4);
 assert.equal(settled.points.length,5);
 assert.equal(settled.points[2].adjustedValue,2802);
});
