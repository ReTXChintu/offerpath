package files

import (
	"errors"
	"lab"
	"sync/atomic"
	"time"
)

func Checks() {
	var running, most atomic.Int32
	size := func(url string) (int, error) {
		n := running.Add(1)
		defer running.Add(-1)
		for {
			m := most.Load()
			if n <= m || most.CompareAndSwap(m, n) {
				break
			}
		}
		time.Sleep(time.Second)
		return len(url), nil
	}
	urls := make([]string, 30)
	for i := range urls {
		urls[i] = "abc"
	}
	lab.Check("The sum is right, every time", func(t *lab.T) {
		t.Bubble(func() {
			for range 5 {
				n, err := TotalSize(urls, 10, size)
				t.NoError(err, "TotalSize")
				t.Equal(n, 90, "the sum of 30 files of size 3")
			}
		})
	})
	lab.Check("At most `limit` at a time, and always that many", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			TotalSize(urls, 5, size)
			t.Ok(most.Load() <= 5, "With a limit of 5, %d requests ran at the same time.", most.Load())
			t.Equal(time.Since(start), 6*time.Second, "30 requests of 1 s, 5 at a time")
		})
	})
	lab.Check("A failing request is reported", func(t *lab.T) {
		t.Bubble(func() {
			down := errors.New("host is down")
			n, err := TotalSize([]string{"a", "bad", "c"}, 1, func(url string) (int, error) {
				if url == "bad" {
					return 0, down
				}
				return size(url)
			})
			t.Ok(errors.Is(err, down), "One request failed with %q, but TotalSize returned the error %v.", down, err)
			t.Equal(n, 0, "the sum returned with an error")
			t.Equal(int(running.Load()), 0, "requests still running")
		})
	})
	lab.Check("No files", func(t *lab.T) {
		t.Bubble(func() {
			n, err := TotalSize(nil, 3, size)
			t.NoError(err, "TotalSize of nothing")
			t.Equal(n, 0, "the sum")
		})
	})
}
