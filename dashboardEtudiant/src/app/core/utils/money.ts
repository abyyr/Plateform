/** Les montants Decimal du backend arrivent soit en number (champs recalculés), soit en string (relations brutes). */
export function toAmount(value: number | string): number {
  return typeof value === 'string' ? Number(value) : value;
}

/** Formate un montant avec sa devise (ex. « 49,00 € »). */
export function formatMoney(value: number | string, currency = 'EUR'): string {
  const amount = toAmount(value);
  if (Number.isNaN(amount)) return '—';
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: currency.toUpperCase() }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
