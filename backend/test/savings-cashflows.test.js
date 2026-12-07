import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSavingsCashflows } from '../savings-cashflows.js';
const receipt = { transaction_id:'today', transaction_type:'deposit', flow:'INCOMING', wallet_owner:'shared-default', currency_id:'eur', asset_amount:{value:'25'}, credited_at:'2026-11-25T09:02:00Z' };
const operation = r => [{operation_id:'plan',operation_type:'savings_plan',transactions:[r]}];
test('credited savings receipt fills missing fiat cashflow without inventing a deposit from the purchase',()=>{
 const rows=mergeSavingsCashflows([],operation(receipt),'eur');
 assert.equal(rows.length,1); assert.equal(rows[0].attributes.is_savings,true); assert.equal(rows[0].attributes.amount,'25');
 assert.equal(mergeSavingsCashflows([],operation({...receipt,transaction_type:'buy'}),'eur').length,0);
 for(const patch of [{flow:'OUTGOING'},{wallet_owner:'securities'},{currency_id:'usd'},{asset_amount:{value:'bad'}},{credited_at:'invalid'},{order_id:'0',asset_balance_after:{value:'-1'}}]) assert.equal(mergeSavingsCashflows([],operation({...receipt,...patch}),'eur').length,0);
});
test('same receipt or legacy savings deposit is counted once, preserving classifications and metadata',()=>{
 const [row]=mergeSavingsCashflows([],operation(receipt),'eur');
 assert.equal(mergeSavingsCashflows([row],operation(receipt),'eur').length,1);
 const legacy={...row,id:'legacy',attributes:{...row.attributes,payment_option_short_name:'paypal'}};
 const merged=mergeSavingsCashflows([legacy],operation(receipt),'eur');
 assert.equal(merged.length,1); assert.equal(merged[0],legacy);
 assert.equal(mergeSavingsCashflows([legacy],operation({...receipt,transaction_id:'tomorrow',credited_at:'2026-11-26T09:02:00Z'}),'eur').length,2);
});
