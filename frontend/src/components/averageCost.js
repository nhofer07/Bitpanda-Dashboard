const number = value => value === '' || value == null || typeof value === 'boolean' ? null : Number(value);

// Euro input is the total additional payment, including the optional fee.
export function averageCostAfterPurchase({ quantity, basisPrice, price, mode, input, fee = 0 }) {
  const oldQuantity = quantity === '' ? 0 : number(quantity);
  const oldPrice = number(basisPrice), purchasePrice = number(price), amount = number(input);
  const purchaseFee = fee === '' ? 0 : number(fee);
  if (!['eur', 'quantity'].includes(mode) || !Number.isFinite(oldQuantity) || oldQuantity < 0
    || oldQuantity > 0 && (!Number.isFinite(oldPrice) || oldPrice < 0)
    || !Number.isFinite(purchasePrice) || purchasePrice <= 0 || !Number.isFinite(amount) || amount <= 0
    || !Number.isFinite(purchaseFee) || purchaseFee < 0) return null;
  const addedQuantity = mode === 'eur' ? (amount - purchaseFee) / purchasePrice : amount;
  if (addedQuantity <= 0) return null;
  const addedCost = mode === 'eur' ? amount : addedQuantity * purchasePrice + purchaseFee;
  const totalQuantity = oldQuantity + addedQuantity;
  const totalCost = oldQuantity * (oldPrice ?? 0) + addedCost;
  const averagePrice = totalCost / totalQuantity;
  if (![addedQuantity, addedCost, totalQuantity, totalCost, averagePrice].every(Number.isFinite)) return null;
  return { addedQuantity, addedCost, totalQuantity, totalCost, averagePrice };
}
