import { describe, expect, it } from 'vitest';
import { calendar, formatCalendar, worldClock, WORLD_SPEED } from '@aether/shared';
describe('authoritative 365-day world calendar', () => {
  const epoch = new Date('2026-11-23T00:00:00Z');
  it('advances four game days per real day', () => { expect(worldClock(epoch, new Date(epoch.getTime() + 86400000)).gameSeconds).toBe(4 * 86400); expect(WORLD_SPEED).toBe(4); });
  it('advances one game hour per real 15 minutes', () => expect(worldClock(epoch, new Date(epoch.getTime() + 900000)).hour).toBe(1));
  it('clamps time before the epoch', () => expect(worldClock(epoch, new Date('2020-01-01')).gameSeconds).toBe(0));
  it('starts in year one', () => expect(calendar(0)).toEqual({ year: 1, month: 1, day: 1, hour: 0, minute: 0 }));
  it('rolls over months', () => expect(calendar(31 * 86400)).toMatchObject({ month: 2, day: 1 }));
  it('has no leap days', () => expect(calendar((365 * 3 + 59) * 86400)).toMatchObject({ year: 4, month: 3, day: 1 }));
  it('rolls over exactly 365 days', () => expect(calendar(365 * 86400)).toMatchObject({ year: 2, month: 1, day: 1 }));
  it('is independent of the caller timezone', () => expect(worldClock(epoch, new Date('2026-11-24T03:00:00+03:00'))).toEqual(worldClock(epoch, new Date('2026-11-24T00:00:00Z'))));
  it('formats Turkish calendar labels', () => expect(formatCalendar(3600)).toBe('1 Ocak 1 · 01:00'));
});
