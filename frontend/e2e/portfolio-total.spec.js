import { test, expect } from '@playwright/test';
import { mockApp, at } from './fixtures.js';

for (const width of [390, 1440]) test(`Gesamt reconstructs account history with an explicit inception (${width}px)`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await mockApp(page);
 const ranges=[];
 await page.route('**/api/portfolio-history?*',route=>{
  const range=new URL(route.request().url()).searchParams.get('range'); ranges.push(range);
  return route.fulfill({json:{available:true,timeframe:['1y','total'].includes(range)?'YEAR':range==='6m'?'SIX_MONTH':'DAY',currency:'EUR',loadedAt:at(12),lastPointAt:at(12),reportedReturnPercent:5,snapshots:[{createdAt:'2025-10-26T12:00:00Z',totalValue:1000},{createdAt:'2026-04-26T12:00:00Z',totalValue:1020},{createdAt:at(12),totalValue:1050}]}});
 });
 await page.goto('/#portfolio');
 const button=page.getByRole('button',{name:'Gesamt',exact:true});
 await button.click(); await expect(button).toHaveClass('active');
 await expect(page.locator('.portfolio-value-chart')).toBeVisible();
 await expect(page.locator('.portfolio-value-card')).toContainText('Gesamter verfügbarer Verlauf');
 await expect(page.locator('.portfolio-value-card')).toContainText('10.11.25');
 expect(ranges).toContain('total');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Gesamt labels saved account history when official history is unavailable',async({page})=>{
 const state=await mockApp(page);
 state.failedPaths=['/api/portfolio-history'];
 await page.goto('/#portfolio');
 await page.getByRole('button',{name:'Gesamt',exact:true}).click();
 await expect(page.locator('.portfolio-value-card')).toContainText('Bitpanda-Verlauf nicht verfügbar. Angezeigt werden gespeicherte Kontostände.');
 await expect(page.locator('.portfolio-value-card .portfolio-value-chart')).toBeVisible();
 await page.locator('.portfolio-chart-notes > summary').click();
 await expect(page.locator('.chart-context .data-quality')).toHaveText('Gespeicherter Verlauf');
});

test('Gesamt includes older saved values while the year chart keeps its API coverage', async ({page}) => {
 const state = await mockApp(page);
 const older = '2025-11-10T12:00:00Z';
 state.dashboard.portfolioHistoryStartedAt = older;
 state.dashboard.snapshots.unshift({createdAt:older,totalValue:900});
 await page.route('**/api/portfolio-history?*', route => {
  const range = new URL(route.request().url()).searchParams.get('range');
  return route.fulfill({json:{available:true,timeframe:['1y','total'].includes(range)?'YEAR':range==='6m'?'SIX_MONTH':'DAY',currency:'EUR',loadedAt:at(12),reportedReturnPercent:5,snapshots:[{createdAt:'2025-11-20T12:00:00Z',totalValue:1000},{createdAt:'2026-04-26T12:00:00Z',totalValue:1020},{createdAt:at(12),totalValue:1050}]}});
 });
 await page.goto('/#portfolio');
 await page.getByRole('button',{name:'Gesamt',exact:true}).click();
 const card = page.locator('.portfolio-value-card');
 await expect(card).toContainText('10.11.25');
 await expect(card).toContainText('Vorhandene Bitpanda-Messpunkte und gespeicherte Kontostände bleiben erhalten');
 await expect(card).not.toContainText('Rendite · Bitpanda');
 await page.getByRole('button',{name:'1 Jahr',exact:true}).click();
 await expect(card).not.toContainText('10.11.25');
});
