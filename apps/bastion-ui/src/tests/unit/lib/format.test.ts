import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { formatDate, formatDateTime, formatRelativeTime, truncate } from '@/lib/format';

describe('formatDate', () => {
  it('should format an ISO date string as a short date', () => {
    const result = formatDate('2025-01-15T10:00:00Z');
    expect(result).toContain('Jan');
    expect(result).toContain('15');
    expect(result).toContain('2025');
  });

  it('should format a Date object', () => {
    const result = formatDate(new Date('2025-06-20T00:00:00Z'));
    expect(result).toContain('Jun');
    expect(result).toContain('20');
    expect(result).toContain('2025');
  });
});

describe('formatDateTime', () => {
  it('should format a date with time', () => {
    const result = formatDateTime('2025-01-15T14:30:00Z');
    expect(result).toContain('Jan');
    expect(result).toContain('15');
    expect(result).toContain('2025');
    // Should include some time component
    expect(result).toMatch(/\d{1,2}:\d{2}/);
  });

  it('should format a Date object with time', () => {
    const result = formatDateTime(new Date('2025-12-25T08:00:00Z'));
    expect(result).toContain('Dec');
    expect(result).toContain('25');
  });
});

describe('formatRelativeTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return "X hours ago" for a date a few hours in the past', () => {
    const result = formatRelativeTime('2025-01-15T10:00:00Z');
    expect(result).toMatch(/2 hours ago/);
  });

  it('should return "X days ago" for a date several days in the past', () => {
    const result = formatRelativeTime('2025-01-12T12:00:00Z');
    expect(result).toMatch(/3 days ago/);
  });

  it('should return "X minutes ago" for a recent date', () => {
    const result = formatRelativeTime('2025-01-15T11:30:00Z');
    expect(result).toMatch(/30 minutes ago/);
  });

  it('should handle future dates', () => {
    const result = formatRelativeTime('2025-01-16T12:00:00Z');
    // Should say "in 1 day" or "tomorrow"
    expect(result).toMatch(/tomorrow|in 1 day/);
  });

  it('should handle dates weeks in the past', () => {
    const result = formatRelativeTime('2025-01-01T12:00:00Z');
    expect(result).toMatch(/2 weeks ago/);
  });

  it('should handle dates months in the past', () => {
    const result = formatRelativeTime('2024-11-15T12:00:00Z');
    expect(result).toMatch(/2 months ago/);
  });

  it('should handle dates years in the past', () => {
    const result = formatRelativeTime('2023-01-15T12:00:00Z');
    expect(result).toMatch(/2 years ago/);
  });

  it('should return "now" or "0 seconds ago" for the current time', () => {
    const result = formatRelativeTime('2025-01-15T12:00:00Z');
    expect(result).toMatch(/now|0 seconds/);
  });
});

describe('truncate', () => {
  it('should return the original string if shorter than maxLength', () => {
    expect(truncate('hello', 10)).toBe('hello');
  });

  it('should return the original string if equal to maxLength', () => {
    expect(truncate('hello', 5)).toBe('hello');
  });

  it('should truncate and add ellipsis if longer than maxLength', () => {
    expect(truncate('hello world', 5)).toBe('hello…');
  });

  it('should handle empty strings', () => {
    expect(truncate('', 5)).toBe('');
  });

  it('should handle maxLength of 0', () => {
    expect(truncate('hello', 0)).toBe('…');
  });
});
