import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, visualFixture, at } from './fixtures.js';

for (const width of [360, 390, 768, 1024, 1440]) {
 test(`Cashflow amounts remain visible including transfers and ignored entries (${width}px)`, async ({page}) => {
  await page.setViewportSize({width,height:1000});
  const fixture=visualFixture();
  fixture.dashboard.transactions=[
   ['deposit','deposit','incoming','1234.56'], ['transfer','withdrawal','outgoing','78.90'], ['ignored','withdrawal','outgoing','0'], ['refund','deposit','incoming','12.34']
  ].map(([id,type,in_or_out,amount])=>({id,attributes:{type,in_or_out,amount,status:'finished',time:{date_iso8601:at(10)}}}));
  const state=await mockApp(page,fixture);state.overrides={transfer:'transfer',ignored:'ignore',refund:'refund'};
  await page.goto('/#fiat');await page.getByRole('button',{name:'Tabelle',exact:true}).click();
  const card=page.locator('.cashflow-table-card');await expect(card).toBeVisible();
  const mobile=width<=600;
  if(mobile){
   for(const amount of ['+1.234,56','−78,90','0,00','+12,34']) await expect(card.locator('.mobile-transaction-card header strong').filter({hasText:amount})).toBeVisible();
  } else if(await card.locator('.adaptive-table').evaluate(el=>el.classList.contains('is-records'))){
   const summaries=card.locator('.adaptive-record > summary');await expect(summaries).toHaveCount(4);
   for(const amount of ['+1.234,56','−78,90','0,00','+12,34']) await expect(summaries.filter({hasText:amount})).toBeVisible();
  } else {
   const rows=card.locator('.adaptive-table > table tbody tr');await expect(rows).toHaveCount(4);
   for(const amount of ['+1.234,56','−78,90','0,00','+12,34']) await expect(rows.locator('.transaction-amount').filter({hasText:amount})).toBeVisible();
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await mkdir('../artifacts/ui-review',{recursive:true});await page.screenshot({path:`../artifacts/ui-review/fixed-cashflow-${width}.png`,fullPage:true});
 });
 test(`Chart explanations are collapsed and aligned below the chart (${width}px)`, async ({page})=>{
  await page.setViewportSize({width,height:1000});await mockApp(page,visualFixture());
  await page.route('**/api/portfolio-history?*',route=>{
   const range=new URL(route.request().url()).searchParams.get('range');
   return route.fulfill({json:{available:true,timeframe:['total','1y'].includes(range)?'YEAR':range==='6m'?'SIX_MONTH':'DAY',currency:'EUR',loadedAt:at(12),lastPointAt:at(12),snapshots:[{createdAt:'2026-10-01T00:00:00Z',totalValue:22000},{createdAt:'2026-10-02T00:00:00Z',totalValue:22100},{createdAt:at(12),totalValue:24563.78}]}});
  });
  await page.goto('/#home');const card=page.locator('.portfolio-value-card');
  await card.getByRole('button',{name:'Gesamt',exact:true}).click();await expect(card.locator('.portfolio-value-chart')).toBeVisible();
  const notes=card.locator('.portfolio-chart-notes');await expect(notes).not.toHaveAttribute('open','');
  await expect(notes.locator('.chart-context')).not.toBeVisible();
  await expect(notes.getByText(/Gesamter verfügbarer Verlauf/)).not.toBeVisible();
  const alignment=await card.locator(':scope > details').evaluateAll(items=>items.map(el=>({x:el.getBoundingClientRect().x,width:el.getBoundingClientRect().width})));
  expect(alignment.length).toBeGreaterThan(1);for(const rect of alignment) { expect(Math.abs(rect.x-alignment[0].x)).toBeLessThan(1);expect(Math.abs(rect.width-alignment[0].width)).toBeLessThan(1); }
  await mkdir('../artifacts/ui-review',{recursive:true});await card.screenshot({path:`../artifacts/ui-review/fixed-chart-${width}.png`});
  await notes.locator('summary').click();await expect(notes.getByText(/Gesamter verfügbarer Verlauf/)).toBeVisible();await expect(notes.getByText(/Vorhandene Bitpanda-Messpunkte und gespeicherte Kontostände bleiben erhalten/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await card.screenshot({path:`../artifacts/ui-review/fixed-chart-open-${width}.png`});
 });
}

for (const width of [360,390]) test(`Asset detail money stays on one line (${width}px)`, async ({page})=>{
 await page.setViewportSize({width,height:844}); await mockApp(page,visualFixture()); await page.goto('/#assets');
 const row=page.locator('.asset-position-details .detail-row').filter({hasText:'Kostenbasis'});
 await expect(row).toBeVisible();
 const metrics=await row.locator('strong').evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(el).lineHeight)}));
 expect(metrics.height).toBeLessThan(metrics.lineHeight*1.5);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('.asset-position-details > .overview-grid').screenshot({path:`../artifacts/ui-review/fixed-asset-details-${width}.png`});
});
