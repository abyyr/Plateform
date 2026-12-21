import type { AnalyticsPeriod } from './dto.js';

export interface PeriodWindow {
  period: AnalyticsPeriod;
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
  dateFormat: string;
}

function periodBounds(period: AnalyticsPeriod, date: Date): { start: Date; end: Date } {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (period === 'week') {
    const start = new Date(Date.UTC(year, month, date.getUTCDate()));
    const daysSinceMonday = (start.getUTCDay() + 6) % 7;
    start.setUTCDate(start.getUTCDate() - daysSinceMonday);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);
    return { start, end };
  }
  if (period === 'month') {
    return {
      start: new Date(Date.UTC(year, month, 1)),
      end: new Date(Date.UTC(year, month + 1, 1)),
    };
  }
  if (period === 'quarter') {
    const quarterStartMonth = Math.floor(month / 3) * 3;
    return {
      start: new Date(Date.UTC(year, quarterStartMonth, 1)),
      end: new Date(Date.UTC(year, quarterStartMonth + 3, 1)),
    };
  }
  return {
    start: new Date(Date.UTC(year, 0, 1)),
    end: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

export function getPeriodWindow(period: AnalyticsPeriod, now: Date = new Date()): PeriodWindow {
  const { start, end } = periodBounds(period, now);
  const previous = periodBounds(period, new Date(start.getTime() - 1));
  return {
    period,
    start,
    end,
    previousStart: previous.start,
    previousEnd: previous.end,
    dateFormat: period === 'week' || period === 'month' ? '%Y-%m-%d' : '%Y-%m',
  };
}

export function dateRange(window: PeriodWindow): { from: string; to: string } {
  return {
    from: window.start.toISOString(),
    to: window.end.toISOString(),
  };
}
