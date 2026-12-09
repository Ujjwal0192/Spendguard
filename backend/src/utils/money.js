export function centsToDecimal(cents) {
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}

// DECIMAL columns come back as strings like "1450.00"; parse without floats.
export function decimalToCents(text) {
  const [whole, fraction = ''] = String(text).split('.');
  return Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
}
