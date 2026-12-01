import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);

export function toUtcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
}

export function parseUtcDateString(dateStr) {
  if (dateStr instanceof Date) {
    return new Date(
      Date.UTC(dateStr.getUTCFullYear(), dateStr.getUTCMonth(), dateStr.getUTCDate(), 0, 0, 0, 0)
    );
  }
  const parsed = dayjs.utc(dateStr);
  return new Date(Date.UTC(parsed.year(), parsed.month(), parsed.date(), 0, 0, 0, 0));
}

export function formatUtcDate(date) {
  const d = parseUtcDateString(date);
  return dayjs.utc(d).format('YYYY-MM-DD');
}

export function getMonthDates(year, month) {
  const daysInMonth = dayjs.utc(`${year}-${String(month).padStart(2, '0')}-01`).daysInMonth();
  const dates = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    dates.push(toUtcDate(year, month, day));
  }
  return dates;
}

export function getDayOfWeekUtc(date) {
  return parseUtcDateString(date).getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
}

export function diffDaysInclusive(startDate, endDate) {
  const start = dayjs.utc(parseUtcDateString(startDate));
  const end = dayjs.utc(parseUtcDateString(endDate));
  return end.diff(start, 'day') + 1;
}

export function enumerateDateRange(startDate, endDate) {
  const start = dayjs.utc(parseUtcDateString(startDate));
  const end = dayjs.utc(parseUtcDateString(endDate));
  const result = [];
  let cursor = start;
  while (!cursor.isAfter(end, 'day')) {
    result.push(cursor.toDate());
    cursor = cursor.add(1, 'day');
  }
  return result;
}
