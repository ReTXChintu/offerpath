package thumbs

import (
	"context"
	"errors"
	"fmt"
	"lab"
	"sync"
	"sync/atomic"
	"time"
)

// labTakes is a Resize that needs d. When it is cancelled, it cleans up for a second.
func labTakes(d time.Duration, started *atomic.Int32) Resize {
	return func(ctx context.Context, _ Job) error {
		started.Add(1)
		select {
		case <-time.After(d):
			return nil
		case <-ctx.Done():
			time.Sleep(time.Second)
			return ctx.Err()
		}
	}
}

func Checks() {
	bg := context.Background()
	lab.Check("Close lets running and waiting jobs finish", func(t *lab.T) {
		t.Bubble(func() {
			var started atomic.Int32
			p := NewPool(1, 5, time.Minute, labTakes(time.Second, &started))
			for i := range 3 {
				t.NoError(p.Submit(Job{ID: fmt.Sprint(i)}), "Submit")
			}
			start := time.Now()
			ctx, cancel := context.WithTimeout(bg, 10*time.Second)
			defer cancel()
			err := p.Close(ctx)
			t.NoError(err, "Close")
			t.Equal(time.Since(start), 3*time.Second, "the time Close took for 3 jobs of 1 s with one worker")
			for i := range 3 {
				t.Equal(p.Status(fmt.Sprint(i)), "done", "the status of job %d", i)
			}
		})
	})
	lab.Check("After Close, Submit returns ErrClosed", func(t *lab.T) {
		t.Bubble(func() {
			var started atomic.Int32
			p := NewPool(1, 5, time.Minute, labTakes(time.Second, &started))
			p.Submit(Job{ID: "a"})
			go p.Close(bg)
			lab.Settle() // Close waits for a
			err := p.Submit(Job{ID: "b"})
			t.Ok(errors.Is(err, ErrClosed), "While Close waits, Submit returned %v.", err)
			t.Equal(p.Status("b"), "", "the status of the refused job")
			time.Sleep(2 * time.Second)
			err = p.Submit(Job{ID: "c"})
			t.Ok(errors.Is(err, ErrClosed), "After Close, Submit returned %v.", err)
		})
	})
	lab.Check("The time is up: cancelled, marked as failed, and Close says so", func(t *lab.T) {
		t.Bubble(func() {
			var started atomic.Int32
			p := NewPool(2, 5, time.Hour, labTakes(30*time.Minute, &started))
			for i := range 4 {
				p.Submit(Job{ID: fmt.Sprint(i)})
			}
			lab.Settle()
			ctx, cancel := context.WithTimeout(bg, 5*time.Second)
			defer cancel()
			start := time.Now()
			err := p.Close(ctx)
			t.Equal(time.Since(start), 6*time.Second, "the time until Close returned: 5 s until ctx ends, and 1 s in which the running jobs clean up")
			t.Ok(errors.Is(err, context.DeadlineExceeded), "Close should return ctx.Err(); it returned %v.", err)
			for i := range 4 {
				t.Equal(p.Status(fmt.Sprint(i)), "failed", "the status of job %d right after Close", i)
			}
			t.Equal(int(started.Load()), 2, "jobs that were started, with 2 workers (the waiting ones should not start any more)")
		})
	})
	lab.Check("A second Close does no harm", func(t *lab.T) {
		t.Bubble(func() {
			var started atomic.Int32
			p := NewPool(1, 1, time.Minute, labTakes(time.Second, &started))
			p.Submit(Job{ID: "a"})
			t.NoError(p.Close(bg), "the first Close")
			t.NoError(p.Close(bg), "the second Close")
		})
	})
	lab.Check("Submitting while the pool is closing never panics", func(t *lab.T) {
		for range 30 {
			p := NewPool(2, 100, time.Minute, func(context.Context, Job) error { return nil })
			var wg sync.WaitGroup
			for i := range 8 {
				wg.Go(func() {
					for n := range 20 {
						p.Submit(Job{ID: fmt.Sprint(i, "-", n)})
					}
				})
			}
			wg.Go(func() { p.Close(bg) })
			wg.Wait()
		}
	})
}
