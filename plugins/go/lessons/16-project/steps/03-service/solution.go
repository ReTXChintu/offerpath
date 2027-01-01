package thumbs

import (
	"context"
	"encoding/json"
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
	mux.HandleFunc("POST /thumbnails", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			URL   string `json:"url"`
			Width int    `json:"width"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil {
			http.Error(w, "the body is not JSON", http.StatusBadRequest)
			return
		}
		if in.URL == "" || in.Width < 1 || in.Width > 2000 {
			http.Error(w, "url is required, and width must be 1 to 2000", http.StatusUnprocessableEntity)
			return
		}
		job := Job{ID: newID(), URL: in.URL, Width: in.Width}
		switch err := q.Submit(job); {
		case errors.Is(err, ErrBusy):
			w.Header().Set("Retry-After", "5")
			http.Error(w, "too much to do", http.StatusServiceUnavailable)
		case err != nil:
			http.Error(w, "can't take the job", http.StatusInternalServerError)
		default:
			w.Header().Set("Location", "/thumbnails/"+job.ID)
			writeJSON(w, http.StatusAccepted, map[string]string{"id": job.ID})
		}
	})
	mux.HandleFunc("GET /thumbnails/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		status := q.Status(id)
		if status == "" {
			http.Error(w, "no such thumbnail", http.StatusNotFound)
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"id": id, "status": status})
	})
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

// Run serves until ctx is over, then stops the server and the queue within grace.
func Run(ctx context.Context, ln net.Listener, h http.Handler, q Queue, grace time.Duration) error {
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 5 * time.Second}
	served := make(chan error, 1)
	go func() { served <- srv.Serve(ln) }()
	select {
	case err := <-served: // it could not serve at all
		return err
	case <-ctx.Done():
	}
	// ctx is over already: the grace period needs a context of its own.
	stopping, cancel := context.WithTimeout(context.Background(), grace)
	defer cancel()
	return errors.Join(srv.Shutdown(stopping), q.Close(stopping))
}
