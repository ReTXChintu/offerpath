// ==== file: pool.go ====
package thumbs

import (
	"context"
	"errors"
	"sync"
	"time"
)

// Job is one picture to make smaller.
type Job struct {
	ID    string
	URL   string
	Width int
}

// Resize makes one picture smaller. It ends early when ctx is over.
type Resize func(ctx context.Context, job Job) error

// ErrBusy means that the queue is full.
var ErrBusy = errors.New("the queue is full")

type Pool struct {
	resize Resize
	limit  time.Duration
	jobs   chan Job
	wg     sync.WaitGroup

	mu     sync.Mutex // guards status
	status map[string]string
}

// NewPool starts the workers. At most `queue` jobs wait, and each may take `limit`.
func NewPool(workers, queue int, limit time.Duration, resize Resize) *Pool {
	p := &Pool{resize: resize, limit: limit, jobs: make(chan Job, queue), status: map[string]string{}}
	for range workers {
		p.wg.Go(func() {
			for job := range p.jobs {
				p.run(job)
			}
		})
	}
	return p
}

func (p *Pool) run(job Job) {
	ctx, cancel := context.WithTimeout(context.Background(), p.limit)
	defer cancel()
	p.set(job.ID, "running")
	if err := p.resize(ctx, job); err != nil {
		p.set(job.ID, "failed")
		return
	}
	p.set(job.ID, "done")
}

func (p *Pool) set(id, status string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.status[id] = status
}

// Submit queues a job, or returns ErrBusy at once.
func (p *Pool) Submit(job Job) error {
	// The lock is held over both steps, so "queued" can't overwrite the worker's "running".
	p.mu.Lock()
	defer p.mu.Unlock()
	select {
	case p.jobs <- job:
		p.status[job.ID] = "queued"
		return nil
	default:
		return ErrBusy
	}
}

// Status is "queued", "running", "done" or "failed", and "" for an unknown job.
func (p *Pool) Status(id string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.status[id]
}

// Close lets the accepted jobs finish and stops the workers.
func (p *Pool) Close() {
	close(p.jobs)
	p.wg.Wait()
}
// ==== file: pool_test.go ====
package thumbs

import (
	"context"
	"errors"
	"testing"
	"testing/synctest"
	"time"
)

// takes is a Resize that needs the time d.
func takes(d time.Duration) Resize {
	return func(ctx context.Context, _ Job) error {
		time.Sleep(d)
		return nil
	}
}

func wantStatus(t *testing.T, p *Pool, id, want string) {
	t.Helper()
	if got := p.Status(id); got != want {
		t.Errorf("status of %s = %q, want %q", id, got, want)
	}
}

func TestLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		slow := func(ctx context.Context, _ Job) error {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Hour):
				return nil
			}
		}
		p := NewPool(1, 1, 30*time.Second, slow)
		p.Submit(Job{ID: "a"})
		time.Sleep(31 * time.Second)
		wantStatus(t, p, "a", "failed")
		p.Close()
	})
}

func TestBusy(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := NewPool(1, 1, time.Minute, takes(time.Second))
		p.Submit(Job{ID: "running"})
		synctest.Wait() // the worker has it, so the queue is empty
		if err := p.Submit(Job{ID: "waiting"}); err != nil {
			t.Errorf("the queue has a free place, but Submit returned %v", err)
		}
		if err := p.Submit(Job{ID: "too many"}); !errors.Is(err, ErrBusy) {
			t.Errorf("the queue is full, but Submit returned %v", err)
		}
		p.Close()
	})
}

func TestError(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := NewPool(1, 1, time.Minute, func(context.Context, Job) error { return errors.New("not a picture") })
		p.Submit(Job{ID: "a"})
		synctest.Wait()
		wantStatus(t, p, "a", "failed")
		p.Close()
	})
}

func TestWorkersAndClose(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		p := NewPool(3, 3, time.Minute, takes(time.Second))
		start := time.Now()
		for _, id := range []string{"a", "b", "c"} {
			p.Submit(Job{ID: id})
		}
		p.Close()
		if took := time.Since(start); took != time.Second {
			t.Errorf("3 jobs of 1 s with 3 workers took %v", took)
		}
		for _, id := range []string{"a", "b", "c"} {
			wantStatus(t, p, id, "done")
		}
	})
}
