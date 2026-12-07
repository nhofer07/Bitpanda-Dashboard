// Supplement the legacy fiat feed with credited savings-plan deposit receipts.
// A buy alone is never proof of an external deposit.
export function mergeSavingsCashflows(transactions = [], operations = [], eurCurrencyId) {
  const result = [...transactions];
  if (!eurCurrencyId) return result;
  const ids = new Set(result.map(t => t.id));
  const matched = new Set();
  for (const operation of operations) {
    if (operation.operation_type !== 'savings_plan') continue;
    for (const receipt of operation.transactions || []) {
      if (!receipt.transaction_id || ids.has(receipt.transaction_id)
        || receipt.transaction_type !== 'deposit' || receipt.flow !== 'INCOMING'
        || receipt.wallet_owner !== 'shared-default' || receipt.currency_id !== eurCurrencyId
        || receipt.compensates || (Number(receipt.order_id) === 0 && Number(receipt.asset_balance_after?.value) === -1)) continue;
      const amount = Number(receipt.asset_amount?.value), time = Date.parse(receipt.credited_at);
      if (!(amount > 0) || !Number.isFinite(amount) || !Number.isFinite(time)) continue;
      const existing = result.find(t => !matched.has(t.id) && t.attributes?.is_savings === true
        && t.attributes?.type === 'deposit' && t.attributes?.in_or_out === 'incoming'
        && Math.abs(Number(t.attributes.amount) - amount) < 0.005
        && Math.abs(Date.parse(t.attributes.time?.date_iso8601 || t.attributes.created_at) - time) <= 5 * 60_000);
      if (existing) { matched.add(existing.id); continue; }
      result.push({ id: receipt.transaction_id, attributes: {
        type: 'deposit', status: 'finished', in_or_out: 'incoming', is_savings: true,
        amount: String(amount), fee: String(Math.abs(Number(receipt.fee_amount?.value) || 0)),
        time: { unix: String(time / 1000), date_iso8601: receipt.credited_at },
        source: 'operations', operation_id: operation.operation_id
      } });
      ids.add(receipt.transaction_id);
      matched.add(receipt.transaction_id);
    }
  }
  return result.sort((a,b) => Number(b.attributes?.time?.unix || 0) - Number(a.attributes?.time?.unix || 0));
}
