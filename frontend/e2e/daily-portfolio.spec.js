import { test, expect } from '@playwright/test';
import { mockApp, at } from './fixtures.js';
import { compactWidgetData } from '../../backend/widget-data.js';

for (const width of [390, 1440]) test(`today matches between cockpit, calendar and widget (${width}px)`, async ({page})=>{
 await page.setViewportSize({width,height:1000});
 const state=await mockApp(page);
 const start=Date.parse('2026-10-25T23:00:00Z');
 const history={available:true,timeframe:'DAY',currency:'EUR',loadedAt:at(12),reportedReturnPercent:99,lastPointAt:at(12),snapshots:Array.from({length:79},(_,i)=>({createdAt:new Date(start+(i-1)*600_000).toISOString(),totalValue:1000+i}))};
 state.dashboard.transactions=[];
 state.dashboard.portfolioApiHistory=history;
 state.dashboard.portfolio.totalValue=1078;
 state.responses={'/api/portfolio-history':history};
 const widget=compactWidgetData(state.dashboard,{},Date.parse(at(12))).dashboardChart;
 expect(widget.change).toBe(78);
 expect(widget.percent).toBe(7.8);
 await page.goto('/#portfolio');
 const performance=page.locator('.portfolio-period-performance');
 await expect(performance).toContainText('7,80');
 await expect(performance).toContainText('78,00');
 await expect(performance).not.toContainText('99,00');
 await expect(page.getByRole('button',{name:'Heute',exact:true})).toBeVisible();
 await page.goto('/#calendar');
 const detail=page.locator('.calendar-details .detail-row').first();
 await expect(detail).toContainText('78,00');
 await expect(detail).toContainText('7,80');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.locator('.calendar-details').screenshot({path:`../artifacts/ui-review/daily-portfolio-calendar-${width}.png`});
});


test('today displays the original opening despite cashflow adjustment', async ({page}) => {
 const state = await mockApp(page);
 const midnight = Date.parse('2026-10-25T23:00:00Z');
 state.dashboard.dailyOpenings = { '2026-10-26': { time: midnight, value: 3161.06, partial: false } };
 state.dashboard.portfolio.totalValue = 3160;
 state.dashboard.transactions = [{ id: 'out', attributes: { type: 'withdrawal', in_or_out: 'outgoing', amount: '8.06', created_at: at(10) } }];
 await page.goto('/#portfolio');
 await expect(page.locator('.portfolio-daily-opening')).toContainText('3.161,06');
 await expect(page.getByRole('button', { name: 'Tatsächliche Werte anzeigen' })).toHaveAttribute('aria-pressed', 'false');
 await page.getByRole('button', { name: 'Tatsächliche Werte anzeigen' }).click();
 await expect(page.locator('.portfolio-value-chart')).toHaveAttribute('aria-label', /von 3.161,06/);
});
