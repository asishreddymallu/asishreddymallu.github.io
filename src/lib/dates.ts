const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEAR_MONTH = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/;

/** "2026" stays "2026"; "2026-12" becomes "Dec 2026". */
export function formatMonth(value: string): string {
  const match = YEAR_MONTH.exec(value);
  const year = match?.[1];
  if (!year) throw new Error(`Expected YYYY or YYYY-MM, got "${value}".`);
  const month = match[2];
  return month ? `${MONTHS[Number(month) - 1]} ${year}` : year;
}

export interface Period {
  start: string;
  end?: string | undefined;
  expected?: boolean | undefined;
}

/** A start, or a range joined with "to" (the design bans dashes in UI copy). */
export function formatPeriod({ start, end, expected = false }: Period): string {
  const from = formatMonth(start);
  if (!end || end === start) return from;
  return `${from} to ${formatMonth(end)}${expected ? ' (expected)' : ''}`;
}
