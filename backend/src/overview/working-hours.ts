// Working time for "how long has this waited": Monday to Saturday, 10:00 to 19:00 India time
// (UTC+5:30, no daylight saving). Sundays do not count and holidays are ignored.
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const IST_OFFSET_MS = 5.5 * HOUR_MS;
const WORK_START_MS = 10 * HOUR_MS;
const WORK_END_MS = 19 * HOUR_MS;
// 1 January 1970 (day 0) was a Thursday; the weekday number below is 0 = Sunday.
const EPOCH_WEEKDAY = 4;

export const WORKING_HOURS_PER_DAY = (WORK_END_MS - WORK_START_MS) / HOUR_MS;

// Milliseconds of working time between two instants. Zero when the end is not after the start.
export function workingMillisBetween(start: Date, end: Date): number {
  const from = start.getTime() + IST_OFFSET_MS;
  const to = end.getTime() + IST_OFFSET_MS;
  if (!(to > from)) {
    return 0;
  }
  let total = 0;
  for (let day = Math.floor(from / DAY_MS); day <= Math.floor(to / DAY_MS); day += 1) {
    if ((day + EPOCH_WEEKDAY) % 7 === 0) {
      continue;
    }
    const windowStart = day * DAY_MS + WORK_START_MS;
    const windowEnd = day * DAY_MS + WORK_END_MS;
    total += Math.max(0, Math.min(to, windowEnd) - Math.max(from, windowStart));
  }
  return total;
}

export function workingHoursBetween(start: Date, end: Date): number {
  return workingMillisBetween(start, end) / HOUR_MS;
}
