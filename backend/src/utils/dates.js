export function toIso(dbDateTime) {
  return dbDateTime ? `${dbDateTime.replace(' ', 'T')}Z` : null;
}
