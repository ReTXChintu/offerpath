package thumbs

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"lab"
	"labhttp"
	"net"
	"net/http"
	"net/http/httptest"
	"sync"
	"time"
)

type labQueue struct {
	busy   bool
	status map[string]string

	mu     sync.Mutex
	jobs   []Job
	events []string
	left   time.Duration // what Close's context had left
}

func (q *labQueue) Submit(j Job) error {
	if q.busy {
		return ErrBusy
	}
	q.jobs = append(q.jobs, j)
	return nil
}
func (q *labQueue) Status(id string) string { return q.status[id] }
func (q *labQueue) note(event string) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.events = append(q.events, event)
}
func (q *labQueue) Close(ctx context.Context) error {
	q.note("queue closed")
	if d, ok := ctx.Deadline(); ok {
		q.left = time.Until(d)
	}
	return ctx.Err()
}

func labJSON(t *lab.T, res *httptest.ResponseRecorder) map[string]any {
	var got map[string]any
	if err := json.Unmarshal(res.Body.Bytes(), &got); err != nil {
		t.Fatalf("The body is not JSON: %q", res.Body.String())
	}
	return got
}

// labServe starts Run on a free port with a handler that takes a while.
func labServe(t *lab.T, takes, grace time.Duration) (url string, stop func(), q *labQueue, entered chan struct{}, result chan error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	t.NoError(err, "net.Listen")
	q = &labQueue{}
	entered = make(chan struct{}, 1)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		entered <- struct{}{}
		time.Sleep(takes)
		q.note("request done")
		io.WriteString(w, "ok")
	})
	result = make(chan error, 1)
	go func() { result <- Run(ctx, ln, h, q, grace) }()
	return "http://" + ln.Addr().String(), cancel, q, entered, result
}

func Checks() {
	id := func() string { return "t1" }
	lab.Check("POST: 202, the address and the id", func(t *lab.T) {
		q := &labQueue{}
		res := labhttp.Do(NewHandler(q, id), "POST", "/thumbnails", `{"url": "https://x.in/a.jpg", "width": 200}`)
		t.Equal(res.Code, 202, "the status")
		t.Equal(res.Result().Header.Get("Location"), "/thumbnails/t1", "the header Location")
		t.Equal(labJSON(t, res), map[string]any{"id": "t1"}, "the JSON")
		t.Equal(q.jobs, []Job{{"t1", "https://x.in/a.jpg", 200}}, "the jobs that were submitted")
	})
	lab.Check("POST: 400 and 422, without a job", func(t *lab.T) {
		q := &labQueue{}
		for body, status := range map[string]int{
			`hello`:                         400,
			`{"width": 200}`:                422,
			`{"url": "https://x.in/a.jpg"}`: 422,
			`{"url": "https://x.in/a.jpg", "width": 2001}`: 422,
			`{"url": "https://x.in/a.jpg", "width": -1}`:   422,
		} {
			t.Equal(labhttp.Do(NewHandler(q, id), "POST", "/thumbnails", body).Code, status, "the status for %s", body)
		}
		t.Equal(len(q.jobs), 0, "jobs submitted")
	})
	lab.Check("A full queue: 503 with Retry-After", func(t *lab.T) {
		res := labhttp.Do(NewHandler(&labQueue{busy: true}, id), "POST", "/thumbnails", `{"url": "https://x.in/a.jpg", "width": 200}`)
		t.Equal(res.Code, 503, "the status")
		t.Equal(res.Result().Header.Get("Retry-After"), "5", "the header Retry-After")
	})
	lab.Check("GET: the status, or 404", func(t *lab.T) {
		h := NewHandler(&labQueue{status: map[string]string{"t7": "running"}}, id)
		res := labhttp.Do(h, "GET", "/thumbnails/t7", "")
		t.Equal(res.Code, 200, "the status code of GET /thumbnails/t7")
		t.Equal(labJSON(t, res), map[string]any{"id": "t7", "status": "running"}, "the JSON")
		t.Equal(labhttp.Do(h, "GET", "/thumbnails/nope", "").Code, 404, "the status code for an unknown id")
	})
	lab.CheckWithin(15*time.Second, "Run: a running request finishes, then the queue is closed", func(t *lab.T) {
		url, stop, q, entered, result := labServe(t, 300*time.Millisecond, 10*time.Second)
		body := make(chan string, 1)
		go func() {
			res, err := http.Get(url)
			if err != nil {
				body <- err.Error()
				return
			}
			defer res.Body.Close()
			b, _ := io.ReadAll(res.Body)
			body <- string(b)
		}()
		<-entered
		stop()
		err := <-result
		t.NoError(err, "Run")
		t.Equal(<-body, "ok", "what the client got whose request was running")
		t.Equal(q.events, []string{"request done", "queue closed"}, "what happened, in order, before Run returned")
		t.Ok(q.left > 0 && q.left < 10*time.Second, "The queue should get what is left of the 10 s; its context had %v left.", q.left)
	})
	lab.CheckWithin(15*time.Second, "Run: after the grace period it gives up, with an error", func(t *lab.T) {
		url, stop, _, entered, result := labServe(t, 8*time.Second, 200*time.Millisecond)
		go http.Get(url)
		<-entered
		stop()
		start := time.Now()
		err := <-result
		t.Ok(time.Since(start) < 5*time.Second, "Run waited %v; the grace period was 200 ms.", time.Since(start).Round(time.Millisecond))
		t.Ok(errors.Is(err, context.DeadlineExceeded), "A request was still running when the time was up, but Run returned %v.", err)
	})
}
