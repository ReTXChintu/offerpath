import { describe, expect, it } from 'vitest';

import { addDaysToKey, weekStart } from '../loop/days';
import { computeStreak } from '../loop/streak';

// 2026-12-24 is a Thursday.
const TODAY = '2026-12-24';
const days = (spec: Record<string, boolean>) =>
  Object.entries(spec).map(([date, goalMet]) => ({ date, goalMet }));

describe('days', () => {
  it('starts weeks on Monday', () => {
    expect(weekStart(TODAY)).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('computeStreak', () => {
  it('is zero with no study days', () => {
    expect(computeStreak([], TODAY)).toEqual({ current: 0, freeDaysLeft: 1, metToday: false });
  });

  it('counts days in a row, and today once its goal is met', () => {
    const d = days({ '2026-12-21': true, '2026-12-22': true, '2026-12-23': true });
    expect(computeStreak(d, TODAY).current).toBe(3);
    expect(computeStreak([...d, { date: TODAY, goalMet: true }], TODAY)).toMatchObject({
      current: 4,
      metToday: true,
    });
  });

  it('does not break while today is still open', () => {
    const d = days({ '2026-12-23': true, [TODAY]: false });
    expect(computeStreak(d, TODAY).current).toBe(1);
  });

  it('bridges one missed day a week, not two', () => {
    // Mon met, Tue missed (free), Wed met.
    const one = days({ '2026-12-21': true, '2026-12-22': false, '2026-12-23': true });
    expect(computeStreak(one, TODAY)).toMatchObject({ current: 2, freeDaysLeft: 0 });
    // A second miss in the same week breaks it.
    const two = days({
      '2026-12-17': true,
      '2026-12-21': false,
      '2026-12-22': false,
      '2026-12-23': true,
    });
    expect(computeStreak(two, TODAY).current).toBe(1);
  });

  it('gives each week its own free day', () => {
    const d = days({
      '2026-12-14': true,
      '2026-12-15': false, // free day, week of 14 Dec
      '2026-12-16': true,
      '2026-12-17': true,
      '2026-12-18': true,
      '2026-12-19': true,
      '2026-12-20': true,
      '2026-12-21': true,
      '2026-12-22': false, // free day, this week
      '2026-12-23': true,
    });
    expect(computeStreak(d, TODAY)).toMatchObject({ current: 8, freeDaysLeft: 0 });
  });

  it('never reaches back before the first day studied', () => {
    const d = days({ '2026-12-23': true });
    expect(computeStreak(d, TODAY)).toMatchObject({ current: 1, freeDaysLeft: 1 });
  });
});
