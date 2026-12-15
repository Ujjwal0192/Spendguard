export const FLAG = Object.freeze({
  OVER_CATEGORY_LIMIT: 'OVER_CATEGORY_LIMIT',
  MISSING_RECEIPT: 'MISSING_RECEIPT',
  POSSIBLE_DUPLICATE: 'POSSIBLE_DUPLICATE',
});

/**
 * Pure rule check. All amounts are integer cents; limits are "strictly greater than", so a claim
 * exactly at the cap or exactly at the receipt threshold passes.
 */
export function evaluatePolicy({ amountCents, hasReceipt, capCents, receiptThresholdCents, isDuplicate }) {
  const flags = [];
  if (amountCents > capCents) flags.push(FLAG.OVER_CATEGORY_LIMIT);
  if (amountCents > receiptThresholdCents && !hasReceipt) flags.push(FLAG.MISSING_RECEIPT);
  if (isDuplicate) flags.push(FLAG.POSSIBLE_DUPLICATE);
  return flags;
}
