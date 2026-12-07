import test from 'node:test';
import assert from 'node:assert/strict';
import { averageCostAfterPurchase } from '../src/components/averageCost.js';
const base={quantity:10,basisPrice:100,price:50,mode:'eur',input:500,fee:0};
test('a cheaper follow-up purchase produces a quantity-weighted average',()=>{
 const r=averageCostAfterPurchase(base);
 assert.equal(r.averagePrice,75);assert.equal(r.totalQuantity,20);assert.equal(r.totalCost,1500);
 const higher=averageCostAfterPurchase({...base,price:200,input:2000});assert.equal(higher.averagePrice,150);
});
test('euro budget includes fees, quantity input adds fees, both describe the same purchase',()=>{
 const euro=averageCostAfterPurchase({...base,input:520,fee:20});
 const quantity=averageCostAfterPurchase({...base,mode:'quantity',input:10,fee:20});
 assert.deepEqual(euro,quantity);assert.equal(euro.averagePrice,76);assert.equal(euro.addedQuantity,10);assert.equal(euro.addedCost,520);
});
test('zero holdings and fractional quantities work without an invented old cost',()=>{
 const r=averageCostAfterPurchase({...base,quantity:0,basisPrice:'',input:100});assert.equal(r.averagePrice,50);
 const tiny=averageCostAfterPurchase({...base,quantity:.1,basisPrice:25000,price:30000,input:300});
 assert.ok(Math.abs(tiny.totalQuantity-.11)<1e-12);assert.ok(Math.abs(tiny.averagePrice-2800/.11)<1e-8);
});
test('missing old basis, invalid numbers, negative costs and budgets consumed by fees are rejected',()=>{
 for (const change of [{basisPrice:''},{quantity:-1},{price:0},{price:Infinity},{input:''},{input:-1},{fee:-1},{fee:500},{fee:501},{mode:'other'},{quantity:Infinity},{basisPrice:NaN}]) assert.equal(averageCostAfterPurchase({...base,...change}),null);
});
