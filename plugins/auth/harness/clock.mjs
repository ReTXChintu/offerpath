// A controlled clock for the Authentication plugin (docs/learn.md, "Node plugins").
//
// Tokens, sessions and lockouts expire. No check waits for that: `Date` stands
// still until the check moves it. Only `Date` is controlled, because the
// lessons use real HTTP servers, and those need real timers. jose, Express and
// the learner's code all read `Date`, so one `advance()` moves all of them.
const RealDate = globalThis.Date;

export function createClock({ start = RealDate.UTC(2026, 0, 5, 9, 0, 0) } = {}) {
  let now = start;
  return {
    now: () => now,
    /** Seconds since 1970, as JWT claims have them. */
    seconds: () => Math.floor(now / 1000),
    advance(ms) {
      now += ms;
    },
    install() {
      class ControlledDate extends RealDate {
        constructor(...args) {
          if (args.length) super(...args);
          else super(now);
        }
        static now() {
          return now;
        }
      }
      globalThis.Date = ControlledDate;
      return () => {
        globalThis.Date = RealDate;
      };
    },
  };
}

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
