import { workingHoursBetween, workingMillisBetween } from '../src/overview/working-hours';

const HOUR = 3_600_000;

// Builds an instant from India local time (UTC+5:30). Month is 1-based.
function ist(year: number, month: number, day: number, hour: number, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - 5.5 * HOUR);
}

// December 2026: Mon 14, Tue 15, Wed 16, Sat 19, Sun 20, Mon 21.
describe('workingMillisBetween', () => {
  it('counts a span inside one working day', () => {
    expect(workingMillisBetween(ist(2026, 12, 16, 11), ist(2026, 12, 16, 14, 30))).toBe(3.5 * HOUR);
  });

  it('is zero for equal instants and when the end is before the start', () => {
    expect(workingMillisBetween(ist(2026, 12, 16, 11), ist(2026, 12, 16, 11))).toBe(0);
    expect(workingMillisBetween(ist(2026, 12, 16, 14), ist(2026, 12, 16, 11))).toBe(0);
    expect(workingMillisBetween(ist(2026, 12, 17, 11), ist(2026, 12, 14, 11))).toBe(0);
  });

  it('spans overnight: evening of one day plus morning of the next', () => {
    // 17:00 to 19:00 = 2 h, then 10:00 to 11:30 = 1.5 h.
    expect(workingMillisBetween(ist(2026, 12, 15, 17), ist(2026, 12, 16, 11, 30))).toBe(3.5 * HOUR);
  });

  it('ignores time before 10:00 and after 19:00', () => {
    expect(workingMillisBetween(ist(2026, 12, 16, 6), ist(2026, 12, 16, 10))).toBe(0);
    expect(workingMillisBetween(ist(2026, 12, 16, 19), ist(2026, 12, 16, 23))).toBe(0);
    expect(workingMillisBetween(ist(2026, 12, 16, 6), ist(2026, 12, 16, 12))).toBe(2 * HOUR);
    expect(workingMillisBetween(ist(2026, 12, 16, 17), ist(2026, 12, 16, 23))).toBe(2 * HOUR);
  });

  it('counts a whole working day as nine hours', () => {
    expect(workingMillisBetween(ist(2026, 12, 16, 0), ist(2026, 12, 17, 0))).toBe(9 * HOUR);
  });

  it('counts Saturday but skips Sunday', () => {
    // Saturday 18:00 to Monday 11:00 = 1 h Saturday + 0 Sunday + 1 h Monday.
    expect(workingMillisBetween(ist(2026, 12, 19, 18), ist(2026, 12, 21, 11))).toBe(2 * HOUR);
    expect(workingMillisBetween(ist(2026, 12, 19, 0), ist(2026, 12, 20, 0))).toBe(9 * HOUR);
  });

  it('is zero for a span entirely on a Sunday', () => {
    expect(workingMillisBetween(ist(2026, 12, 20, 9), ist(2026, 12, 20, 20))).toBe(0);
  });

  it('counts six working days in a full week and 12 in two weeks', () => {
    expect(workingMillisBetween(ist(2026, 12, 14, 0), ist(2026, 12, 21, 0))).toBe(54 * HOUR);
    expect(workingMillisBetween(ist(2026, 12, 14, 0), ist(2026, 12, 28, 0))).toBe(108 * HOUR);
  });

  it('handles a multi-week span with partial days at both ends', () => {
    // Wed 16 Dec 15:00 to Wed 6 Jan 2027 12:00: 4 h + 5 full weeks' days.
    // Wed 16: 4 h; Thu 17 to Sat 19: 27 h; Mon 21 to Sat 26: 54 h; Mon 28 to Sat 2 Jan: 54 h;
    // Mon 4 to Tue 5 Jan: 18 h; Wed 6 Jan 10:00 to 12:00: 2 h.
    expect(workingHoursBetween(ist(2026, 12, 16, 15), ist(2027, 1, 6, 12))).toBe(4 + 27 + 54 + 54 + 18 + 2);
  });

  it('uses India time, not UTC, for the day boundaries', () => {
    // 04:30 UTC is 10:00 India; 13:30 UTC is 19:00 India.
    expect(workingMillisBetween(new Date('2026-12-16T04:30:00Z'), new Date('2026-12-16T13:30:00Z'))).toBe(9 * HOUR);
    // Sunday 20 Dec 20:00 UTC is Monday 01:30 India: nothing worked yet.
    expect(workingMillisBetween(new Date('2026-12-20T20:00:00Z'), new Date('2026-12-21T04:30:00Z'))).toBe(0);
  });
});
