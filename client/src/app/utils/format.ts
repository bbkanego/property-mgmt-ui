/** Format a monetary amount for display (two decimals, no currency symbol). */
export function formatAmount(amount: number): string {
  return amount.toFixed(2);
}

/** Capitalize an enum-ish wire value for display (e.g. property status). */
export function labelize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
