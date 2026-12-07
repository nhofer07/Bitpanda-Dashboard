import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { mockApp, visualFixture } from './fixtures.js';

for (const width of [390,1440]) test(`Handeln opens the selected asset under Markt & Handel (${width}px)`, async ({page})=>{
 await page.setViewportSize({width,height:1000});const state=await mockApp(page,visualFixture());
 await page.route('**/api/public-account*',route=>route.fulfill({json:{resources:{assets:{ok:true,data:[{id:'btc',symbol:'BTC',buy_active:true,sell_active:true},{id:'msft',symbol:'MSFT',buy_active:true,sell_active:true}]},currencies:{ok:true,data:[{id:'eur',symbol:'EUR'}]},portfolio:{ok:true,data:[{asset_id:'btc',balance:'.1',available_balance:'.05'},{asset_id:'msft',balance:'20',available_balance:'20'},{currency_id:'eur',balance:'1000',available_balance:'1000'}]},earnConfigs:{ok:true,data:[{id:'earn-btc',asset_id:'btc',enabled:true,soldout:false,annual_percentage_rate:3.2,mode:'staking'}]}}}}));
 await page.goto('/#assets');await expect(page.locator('.asset-entry-list')).toBeVisible();
 await expect(page.locator('.asset-actions')).toHaveCount(0);
 await page.getByRole('button',{name:'Chart für Microsoft öffnen',exact:true}).click();
 await page.getByRole('button',{name:'Handeln',exact:true}).click();await expect(page).toHaveURL(/#bitpanda$/);
 const panel=page.getByRole('region',{name:'Bitpanda-Handel · Microsoft',exact:true});await expect(panel).toBeVisible();
 await expect(panel.getByRole('heading',{name:'MSFT handeln',exact:true})).toBeVisible();
 await expect(panel.locator('.trade-balance')).toContainText('20 MSFT');
 await expect(page.locator('.market-history')).toHaveCount(0);await expect(page.locator('.asset-position-details')).toHaveCount(0);
 await page.reload();await expect(page.getByRole('region',{name:'Bitpanda-Handel · Microsoft',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Handel für Bitcoin öffnen',exact:true}).click();
 await expect(page.getByRole('heading',{name:'BTC zu Earn hinzufügen',exact:true})).toBeVisible();
 await mkdir('../artifacts/ui-review',{recursive:true});await page.screenshot({path:`../artifacts/ui-review/bitpanda-trading-${width}.png`,fullPage:true});
 await page.getByRole('button',{name:'Asset ansehen',exact:true}).click();await expect(page).toHaveURL(/#assets$/);
 await expect(page.getByRole('region',{name:'Kursdetails Bitcoin',exact:true})).toBeVisible();await expect(page.locator('.asset-actions')).toHaveCount(0);
 expect(state.accepted).toBe(0);expect(state.quotes).toBe(0);
});

test('Bitpanda is reachable directly and can find assets without an existing position',async({page})=>{
 const fixture=visualFixture();fixture.dashboard.openPositions=[];fixture.dashboard.profitLoss.assets=[];
 const state=await mockApp(page,fixture);await page.goto('/#bitpanda');
 await page.getByRole('textbox',{name:'Alle Assets durchsuchen'}).fill('Bitcoin');await page.clock.fastForward(400);
 await page.locator('.asset-search-result').click();await expect(page).toHaveURL(/#bitpanda$/);
 await expect(page.getByRole('heading',{name:'BTC handeln',exact:true})).toBeVisible();
 expect(state.accepted).toBe(0);expect(state.quotes).toBe(0);
});

for (const side of ['BUY','SELL']) test(`${side} price renews after expiry without executing a trade`,async({page})=>{
 const state=await mockApp(page,visualFixture());
 let quotes=0;
 await page.route('**/api/trading/quotes',async r=>r.fulfill({json:{quote_id:`renew-${++quotes}`,quote:{quantity:'.001',price:'30000',notional:'30',expires_at:await page.evaluate(()=>new Date(Date.now()+4000).toISOString())}}}));
 await page.goto('/#bitpanda');
 const actions=page.locator('.asset-actions');
 await actions.getByLabel('Aktion',{exact:true}).selectOption(side);
 await actions.getByLabel('Stückzahl',{exact:true}).fill('.001');
 await actions.getByRole('button',{name:'Bitpanda-Preis anfordern',exact:true}).click();
 for(let i=0;i<3;i++) {
  await page.clock.fastForward(4100);
  await expect.poll(()=>quotes).toBe(i+2);
  await expect(actions.getByRole('button',{name:side === 'BUY' ? 'Jetzt verbindlich kaufen' : 'Jetzt verbindlich verkaufen',exact:true})).toBeEnabled();
 }
 expect(state.accepted).toBe(0);
 await expect(actions.locator('.quote-review')).toContainText('automatisch erneuert');
});
