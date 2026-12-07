import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { archivePortfolioHistory, readPortfolioHistoryArchive } from '../portfolio-history-archive.js';
const history = (dates, loadedAt = '2026-11-15T12:00:00Z') => ({available:true,timeframe:'YEAR',currency:'EUR',loadedAt,reportedReturnPercent:12,snapshots:dates.map((date,i)=>({createdAt:date,totalValue:100+i}))});
test('rolling API history survives expiration, restart, concurrent writes and primary corruption', async t => {
 const dir = await fs.mkdtemp(path.join(os.tmpdir(),'portfolio-archive-')); t.after(()=>fs.rm(dir,{recursive:true,force:true})); const file=path.join(dir,'history.json');
 await archivePortfolioHistory(file,history(['2025-11-10','2025-11-20']));
 await Promise.all([archivePortfolioHistory(file,history(['2025-11-20','2026-11-15'],'2026-11-16T12:00:00Z')),archivePortfolioHistory(file,history(['2026-11-15','2026-11-16'],'2026-11-17T12:00:00Z'))]);
 let saved=await readPortfolioHistoryArchive(file);
 assert.equal(saved.snapshots.length,4); assert.equal(saved.snapshots[0].createdAt,'2025-11-10'); assert.equal(saved.reportedReturnPercent,null);
 await fs.writeFile(file,'broken'); saved=await readPortfolioHistoryArchive(file); assert.equal(saved.snapshots.length,4);
 await archivePortfolioHistory(file,history(['2025-11-10','2025-11-20']));
 assert.equal((await readPortfolioHistoryArchive(file)).snapshots.length,4);
 assert.equal((await readPortfolioHistoryArchive(file)).loadedAt,'2026-11-17T12:00:00Z');
});
test('invalid or other-resolution history cannot replace an archive; account files remain separate',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'portfolio-archive-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'a.json');
 const valid=history(['2025-11-10','2025-11-20']);await archivePortfolioHistory(file,valid);
 for(const invalid of [{...valid,timeframe:'DAY'},{...valid,currency:'USD'},{...valid,snapshots:[]},{...valid,snapshots:[{createdAt:'bad',totalValue:1},{createdAt:'2026-01-01',totalValue:2}]}]) await assert.rejects(archivePortfolioHistory(file,invalid));
 assert.equal((await readPortfolioHistoryArchive(file)).snapshots.length,2);
 assert.equal(await readPortfolioHistoryArchive(path.join(dir,'b.json')),null);
});

test('total endpoint reads durable history after restart and offline, year retains its own window',async()=>{
 const vm=await import('node:vm');
 const source=await fs.readFile(new URL('../server.js',import.meta.url),'utf8');
 let handler,offline=false;
 const recent=history(['2025-11-20','2026-11-15']);const archived={...history(['2025-11-10','2025-11-20','2026-11-15']),archived:true};
 const context=vm.createContext({app:{get:(name,fn)=>{handler=fn;}},path,accountDir:()=>'/account-a',PORTFOLIO_TIMEFRAMES:{'1y':'YEAR'},settingsRevision:0,portfolioHistoryLoader:{load:async()=>{if(offline)throw Error('offline');return recent;}},readPortfolioHistoryArchive:async file=>{assert.equal(file,'/account-a/portfolio-history-archive.json');return archived;}});
 vm.runInContext(source.slice(source.indexOf('app.get("/portfolio-history",'),source.indexOf('function appendPortfolioSnapshot(')),context);
 async function request(range){let data,status=200;const res={status(code){status=code;return this;},json(value){data=value;return this;}};await handler({query:{range}},res);return{data,status};}
 assert.equal((await request('total')).data.snapshots[0].createdAt,'2025-11-10');
 assert.equal((await request('1y')).data.snapshots[0].createdAt,'2025-11-20');
 offline=true;const result=await request('total');assert.equal(result.status,200);assert.equal(result.data.stale,true);assert.equal(result.data.snapshots.length,3);
 context.readPortfolioHistoryArchive=async()=>{context.settingsRevision++;return archived;};
 assert.equal((await request('total')).status,409);
});

test('Gesamt keeps 20 November 2025 after the rolling year moves past it', async t => {
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'portfolio-fixed-start-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'portfolio-history-archive.json');
 const first='2025-11-20T00:00:00.000Z'; // 20.11.2025, 01:00 Vienna
 const initial=await archivePortfolioHistory(file,history([first,'2026-11-14T00:00:00.000Z']));
 const originalFirst=structuredClone(initial.snapshots[0]);
 for (const [dates,loadedAt] of [
  [['2025-11-22T00:00:00.000Z','2026-11-21T00:00:00.000Z'],'2026-11-21T12:00:00Z'],
  [['2026-11-22T00:00:00.000Z','2027-11-21T00:00:00.000Z'],'2027-11-21T12:00:00Z']
 ]) {
  await archivePortfolioHistory(file,history(dates,loadedAt));
  const saved=await readPortfolioHistoryArchive(file);
  assert.equal(saved.firstPointAt,first);
  assert.equal(saved.portfolioHistoryStartedAt,first);
  assert.deepEqual(saved.snapshots[0],originalFirst);
  assert.equal(saved.lastPointAt,dates.at(-1));
 }
});
