// The claim code is a formatted view of the primary key, so it can never collide.
export const formatClaimCode = (id) => `EXP-${String(id).padStart(6, '0')}`;

export function parseClaimCode(text) {
  const match = /^EXP-(\d{1,12})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}
