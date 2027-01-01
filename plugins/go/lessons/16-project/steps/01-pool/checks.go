package thumbs

import (
	"context"
	"errors"
	"fmt"
	"lab"
	"sync"
	"time"
)

// labTakes is a Resize that needs d, or ends with its context.
func labTakes(d time.Duration, err error) Resize {
	return func(ctx context.Context, _ Job) error {
		select {
		case <-time.After(d):
			return err
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

func Checks() {
	lab.Check("A job goes from queued to running to done", func(t *lab.T) {
		t.Bubble(func() {
			p := NewPool(1, 5, time.Minute, labTakes(time.Second, nil))
			defer p.Close()
			start := time.Now()
			t.NoError(p.Submit(Job{ID: "a"}), "Submit")
			lab.Settle()
			t.NoError(p.Submit(Job{ID: "b"}), "Submit")
			t.Equal(time.Since(start), time.Duration(0), "the time that two calls of Submit took")
			lab.Settle()
			t.Equal([]string{p.Status("a"), p.Status("b")}, []string{"running", "queued"}, "the status of a and b with one worker")
			time.Sleep(1500 * time.Millisecond)
			t.Equal([]string{p.Status("a"), p.Status("b")}, []string{"done", "running"}, "the status of a and b after 1.5 s")
			t.Equal(p.Status("nobody"), "", "the status of an unknown id")
		})
	})
	lab.Check("A full queue: ErrBusy at once", func(t *lab.T) {
		t.Bubble(func() {
			p := NewPool(1, 1, time.Minute, labTakes(time.Second, nil))
			defer p.Close()
			p.Submit(Job{ID: "a"})
			lab.Settle() // a is running, the queue is empty
			t.NoError(p.Submit(Job{ID: "b"}), "Submit with one free place in the queue")
			start := time.Now()
			err := p.Submit(Job{ID: "c"})
			t.Ok(errors.Is(err, ErrBusy), "One job runs, one waits, and the queue has one place. The third Submit returned %v.", err)
			t.Equal(time.Since(start), time.Duration(0), "the time until Submit said so")
			t.Equal(p.Status("c"), "", "the status of the refused job")
		})
	})
	lab.Check("Several workers run at the same time", func(t *lab.T) {
		t.Bubble(func() {
			p := NewPool(3, 9, time.Minute, labTakes(time.Second, nil))
			start := time.Now()
			for i := range 9 {
				p.Submit(Job{ID: fmt.Sprint(i)})
			}
			p.Close()
			t.Equal(time.Since(start), 3*time.Second, "9 jobs of 1 s with 3 workers, until Close returned")
			for i := range 9 {
				t.Equal(p.Status(fmt.Sprint(i)), "done", "the status of job %d after Close", i)
			}
		})
	})
	lab.Check("A job that takes too long fails, and the worker goes on", func(t *lab.T) {
		t.Bubble(func() {
			p := NewPool(1, 5, 2*time.Second, func(ctx context.Context, job Job) error {
				if job.ID == "slow" {
					return labTakes(time.Hour, nil)(ctx, job)
				}
				return nil
			})
			defer p.Close()
			p.Submit(Job{ID: "slow"})
			p.Submit(Job{ID: "next"})
			time.Sleep(2*time.Second + time.Millisecond)
			t.Equal(p.Status("slow"), "failed", "the status after the limit of 2 s")
			t.Equal(p.Status("next"), "done", "the status of the job behind it")
		})
	})
	lab.Check("An error of resize: failed", func(t *lab.T) {
		t.Bubble(func() {
			p := NewPool(1, 1, time.Minute, labTakes(time.Second, errors.New("not a picture")))
			p.Submit(Job{ID: "a"})
			p.Close()
			t.Equal(p.Status("a"), "failed", "the status")
		})
	})
	lab.Check("Many requests at the same time", func(t *lab.T) {
		p := NewPool(4, 1000, time.Minute, func(context.Context, Job) error { return nil })
		var wg sync.WaitGroup
		for i := range 20 {
			wg.Go(func() {
				for n := range 20 {
					id := fmt.Sprint(i, "-", n)
					p.Submit(Job{ID: id})
					p.Status(id)
				}
			})
		}
		wg.Wait()
		p.Close()
		for i := range 20 {
			for n := range 20 {
				t.Equal(p.Status(fmt.Sprint(i, "-", n)), "done", "the status of job %d-%d after Close", i, n)
			}
		}
	})
}
