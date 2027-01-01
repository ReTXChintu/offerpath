package thumbs

import (
	"context"
	"errors"
	"net"
	"net/http"
	"time"
)

// ErrBusy means that the queue is full.
var ErrBusy = errors.New("the queue is full")

type Job struct {
	ID    string
	URL   string
	Width int
}

// Queue is the worker pool from the last step, as the HTTP side sees it.
type Queue interface {
	Submit(job Job) error
	Status(id string) string // "" for an unknown id
	Close(ctx context.Context) error
}

// NewHandler is the HTTP API of the service.
func NewHandler(q Queue, newID func() string) http.Handler {
	mux := http.NewServeMux()
	return mux
}

// Run serves until ctx is over, then stops the server and the queue within grace.
func Run(ctx context.Context, ln net.Listener, h http.Handler, q Queue, grace time.Duration) error {
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 5 * time.Second}
	go func() {
		<-ctx.Done()
		srv.Shutdown(ctx)
	}()
	return srv.Serve(ln)
}
