package jobs

import (
	"context"
	"errors"
	"lab"
	"time"
)

type labKey struct{}

func Checks() {
	lab.Check("It asks at once, then after every pause, until it is done", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			var at []time.Duration
			err := Poll(context.Background(), 5*time.Second, func(context.Context) (bool, error) {
				at = append(at, time.Since(start))
				return len(at) == 3, nil
			})
			t.NoError(err, "Poll")
			t.Equal(at, []time.Duration{0, 5 * time.Second, 10 * time.Second}, "when check was called (in nanoseconds)")
			t.Equal(time.Since(start), 10*time.Second, "the time until Poll returned")
		})
	})
	lab.Check("An error of check ends it", func(t *lab.T) {
		t.Bubble(func() {
			gone := errors.New("no such job")
			err := Poll(context.Background(), time.Second, func(context.Context) (bool, error) { return false, gone })
			t.Ok(errors.Is(err, gone), "check failed with %q, but Poll returned %v.", gone, err)
		})
	})
	lab.Check("Cancelled in the middle of a pause: it returns at once", func(t *lab.T) {
		t.Bubble(func() {
			ctx, cancel := context.WithCancel(context.Background())
			time.AfterFunc(12*time.Second, cancel)
			start := time.Now()
			calls := 0
			err := Poll(ctx, 10*time.Second, func(context.Context) (bool, error) {
				calls++
				return calls == 50, nil
			})
			t.Equal(time.Since(start), 12*time.Second, "the time until Poll returned, when the context is cancelled after 12 s")
			t.Ok(errors.Is(err, context.Canceled), "Poll should return ctx.Err(), context.Canceled; it returned %v.", err)
			t.Equal(calls, 2, "calls of check in 12 s, with a pause of 10 s")
		})
	})
	lab.Check("A deadline works the same way", func(t *lab.T) {
		t.Bubble(func() {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			calls := 0
			err := Poll(ctx, time.Hour, func(context.Context) (bool, error) { calls++; return calls == 5, nil })
			t.Ok(errors.Is(err, context.DeadlineExceeded), "Poll should return context.DeadlineExceeded; it returned %v.", err)
		})
	})
	lab.Check("check gets the caller's context", func(t *lab.T) {
		t.Bubble(func() {
			ctx, cancel := context.WithTimeout(context.WithValue(context.Background(), labKey{}, "request 7"), time.Minute)
			defer cancel()
			var seen context.Context
			Poll(ctx, time.Second, func(c context.Context) (bool, error) { seen = c; return true, nil })
			t.Ok(seen != nil && seen.Value(labKey{}) == "request 7", "check got another context, so its request would go on after a cancel.")
			_, ok := seen.Deadline()
			t.Ok(ok, "The context that check got has no deadline, but the caller's has one.")
		})
	})
}
