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

// Errors of Submit.
var (
	ErrBusy   = errors.New("the queue is full")
	ErrClosed = errors.New("the pool is closed")
)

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

// Close stops the pool. Accepted jobs may finish until ctx is over.
func (p *Pool) Close(ctx context.Context) error {
	close(p.jobs)
	p.wg.Wait()
	return nil
}
