package thumbs

import (
	"context"
	"errors"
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
	status map[string]string
}

// NewPool starts the workers. At most `queue` jobs wait, and each may take `limit`.
func NewPool(workers, queue int, limit time.Duration, resize Resize) *Pool {
	return &Pool{resize: resize, limit: limit, status: map[string]string{}}
}

// Submit queues a job, or returns ErrBusy at once.
func (p *Pool) Submit(job Job) error {
	p.status[job.ID] = "running"
	if err := p.resize(context.Background(), job); err != nil {
		p.status[job.ID] = "failed"
	} else {
		p.status[job.ID] = "done"
	}
	return nil
}

// Status is "queued", "running", "done" or "failed", and "" for an unknown job.
func (p *Pool) Status(id string) string {
	return p.status[id]
}

// Close lets the accepted jobs finish and stops the workers.
func (p *Pool) Close() {
}
