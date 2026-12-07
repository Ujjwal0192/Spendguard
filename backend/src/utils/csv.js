const FORMULA_LEADERS = new Set(['=', '+', '-', '@', '\t', '\r']);

export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_LEADERS.has(text[0])) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const csvLine = (cells) => cells.map(csvCell).join(',');
