import { lagosDay, startOfLagosDay } from './format';

const DAY = 86_400_000;

/** Start of the window: midnight (Lagos) `days - 1` days ago. */
export function windowStart(days: number) {
  return new Date(startOfLagosDay().getTime() - (days - 1) * DAY);
}

/** Sums values per Lagos day over the last `days` days (oldest first). */
export function daily<T>(items: T[], days: number, date: (x: T) => Date, value: (x: T) => number = () => 1) {
  const from = windowStart(days);
  const keys = Array.from({ length: days }, (_, i) => lagosDay(new Date(from.getTime() + i * DAY)));
  const map = new Map(keys.map((k) => [k, 0]));
  for (const x of items) {
    const k = lagosDay(date(x));
    if (map.has(k)) map.set(k, map.get(k)! + value(x));
  }
  return keys.map((k) => ({ day: k, label: `${k.slice(8)}/${k.slice(5, 7)}`, value: map.get(k)! }));
}
