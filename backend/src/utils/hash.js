import { createHash } from 'node:crypto';

export const sha256Hex = (text) => createHash('sha256').update(text).digest('hex');

export function normalizeMerchant(name) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function computeFingerprint(userId, merchantNormalized, amountCents) {
  return sha256Hex(`${userId}|${merchantNormalized}|${amountCents}`);
}
