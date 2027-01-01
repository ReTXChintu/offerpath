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

	all  context.Context // the parent of every job's context
	stop context.CancelFunc

	mu     sync.Mutex // guards status and closed, and closing jobs
	status map[string]string
	closed bool
}

// NewPool starts the workers. At most `queue` jobs wait, and each may take `limit`.
func NewPool(workers, queue int, limit time.Duration, resize Resize) *Pool {
	p := &Pool{resize: resize, limit: limit, jobs: make(chan Job, queue), status: map[string]string{}}
	p.all, p.stop = context.WithCancel(context.Background())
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
	if p.all.Err() != nil {
		p.set(job.ID, "failed")
		return
	}
	ctx, cancel := context.WithTimeout(p.all, p.limit)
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

// Submit queues a job, or returns ErrBusy or ErrClosed at once.
func (p *Pool) Submit(job Job) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return ErrClosed
	}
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

// Close stops the pool. Accepted jobs may finish until ctx is over; then they are cancelled.
func (p *Pool) Close(ctx context.Context) error {
	p.mu.Lock()
	if !p.closed {
		p.closed = true
		close(p.jobs)
	}
	p.mu.Unlock()

	done := make(chan struct{})
	go func() {
		p.wg.Wait()
		close(done)
	}()
	defer p.stop()
	select {
	case <-done:
		return nil
	case <-ctx.Done():
		p.stop()
		<-done
		return ctx.Err()
	}
}
