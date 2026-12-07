import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, visualFixture } from './fixtures.js';

test('actual portfolio values are off on every fresh page load',async({page})=>{
 await mockApp(page,visualFixture());await page.goto('/#home');
 const toggle=page.getByRole('button',{name:'Tatsächliche Werte anzeigen',exact:true});
 await expect(toggle).toHaveAttribute('aria-pressed','false');await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','true');
 await page.clock.fastForward(61_000);await expect(toggle).toHaveAttribute('aria-pressed','true');
 await page.reload();await expect(toggle).toHaveAttribute('aria-pressed','false');
});

for (const width of [390,1024,1440]) test(`category amounts and euro symbols stay together (${width}px)`,async({page})=>{
 await page.setViewportSize({width,height:1000});const fixture=visualFixture();
 fixture.dashboard.profitLoss.assets.push({...fixture.dashboard.profitLoss.assets[0],assetKey:'XAU',name:'Gold',displayName:'Gold',category:'metal',categoryLabel:'Edelmetall',realizedProfit:-1234.56});
 for(const asset of fixture.dashboard.profitLoss.assets) asset.realizedProfit=asset.category==='metal'?-1234.56:12345.67;
 await mockApp(page,fixture);await page.goto('/#profits');const grid=page.locator('.category-summary-grid');await expect(grid.locator('.category-summary-card')).toHaveCount(4);
 const wraps=await grid.locator('.category-profit-amount, .detail-row strong').evaluateAll(items=>items.filter(el=>{
  const range=document.createRange();range.selectNodeContents(el);return range.getClientRects().length>1;
 }).map(el=>el.textContent));expect(wraps).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await mkdir('../artifacts/ui-review',{recursive:true});await grid.screenshot({path:`../artifacts/ui-review/category-amounts-${width}.png`});
});

test('Fusion limit submit creates a Limit Sell order and explains already reached limits',async({page})=>{
 const state=await mockApp(page,visualFixture());let submitted;
 await page.route('**/api/fusion/orders',route=>{
  submitted=route.request().postDataJSON();return route.fulfill({json:{id:'simulated-limit-order',status:'new'}});
 });
 await page.goto('/#fusion');const ticket=page.locator('.fusion-ticket');
 await ticket.getByLabel('Richtung',{exact:true}).selectOption('sell');await ticket.getByLabel('Ordertyp',{exact:true}).selectOption('limit');
 await ticket.getByLabel('Angabe',{exact:true}).selectOption('quantity');await ticket.getByLabel('Wert',{exact:true}).fill('0.01');
 await ticket.getByLabel('Limitpreis',{exact:true}).fill('35000');
 await expect(ticket.getByRole('button',{name:'Limit-Verkaufsorder erstellen',exact:true})).toBeEnabled();
 await expect(ticket.locator('.fusion-limit-immediate')).toHaveCount(0);
 await mkdir('../artifacts/ui-review',{recursive:true});await ticket.screenshot({path:'../artifacts/ui-review/fusion-limit-sell.png'});
 await ticket.getByLabel('Limitpreis',{exact:true}).fill('25000');await expect(ticket.locator('.fusion-limit-immediate')).toContainText('wartet nicht auf einen Kursrückgang');
 await ticket.getByLabel('Limitpreis',{exact:true}).fill('35000');
 await ticket.getByRole('button',{name:'Limit-Verkaufsorder erstellen',exact:true}).click();
 expect(submitted).toEqual({pair:'BTC-EUR',side:'sell',type:'limit',quantity:'0.01',limitPrice:'35000',confirmation:'FUSION HANDELN'});
 await expect(page.getByText(/Verkaufsorder angenommen/)).toBeVisible();expect(state.accepted).toBe(0);
});
