const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

const DATE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
  ...DATE_FORMAT,
  hour: 'numeric',
  minute: '2-digit',
};

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
  ['second', 1],
];

/**
 * Formats a date as a short readable string.
 * @param date - ISO string or Date object.
 * @returns Formatted string like "Jan 15, 2025".
 */
export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString(undefined, DATE_FORMAT);
}

/**
 * Formats a date with time.
 * @param date - ISO string or Date object.
 * @returns Formatted string like "Jan 15, 2025, 2:30 PM".
 */
export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleDateString(undefined, DATE_TIME_FORMAT);
}

/**
 * Formats a date as a relative time string using Intl.RelativeTimeFormat.
 * @param date - ISO string or Date object.
 * @returns Relative time string like "2 hours ago" or "3 days ago".
 */
export function formatRelativeTime(date: string | Date): string {
  const now = Date.now();
  const diffSeconds = Math.round((new Date(date).getTime() - now) / 1000);
  const absDiff = Math.abs(diffSeconds);

  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  for (const [unit, secondsInUnit] of RELATIVE_UNITS) {
    if (absDiff >= secondsInUnit) {
      const value = Math.round(diffSeconds / secondsInUnit);
      return rtf.format(value, unit);
    }
  }

  return rtf.format(0, 'second');
}

/**
 * Truncates a string to a maximum length, appending "…" if truncated.
 * @param str - The string to truncate.
 * @param maxLength - Maximum length before truncation.
 * @returns The original or truncated string.
 */
export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) {
    return str;
  }
  return str.slice(0, maxLength) + '…';
}
