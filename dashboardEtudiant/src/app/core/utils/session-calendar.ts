export type ScheduleView = 'day' | 'week' | 'month';

export interface SessionDateWindow {
  start: Date;
  end: Date;
}

export function normalizeScheduleAnchor(view: ScheduleView, date: Date): Date {
  const anchor = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  if (view === 'week') anchor.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  return anchor;
}

export function visibleScheduleDates(view: ScheduleView, anchor: Date): Date[] {
  const start = normalizeScheduleAnchor(view, anchor);
  if (view === 'day') return [start];
  if (view === 'week') return Array.from({ length: 7 }, (_, index) => addDays(start, index));

  const firstDay = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  firstDay.setDate(firstDay.getDate() - ((firstDay.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, index) => addDays(firstDay, index));
}

export function visibleSessionWindow(view: ScheduleView, anchor: Date): SessionDateWindow {
  const dates = visibleScheduleDates(view, anchor);
  const start = dates[0];
  const last = dates[dates.length - 1];
  return {
    start,
    end: new Date(last.getFullYear(), last.getMonth(), last.getDate(), 23, 59, 59, 999),
  };
}

export function shiftScheduleAnchor(view: ScheduleView, anchor: Date, direction: -1 | 1): Date {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
  return addDays(anchor, (view === 'week' ? 7 : 1) * direction);
}

export function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toDateTimeLocal(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function dateTimeLocalToIso(value: string): string | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}
