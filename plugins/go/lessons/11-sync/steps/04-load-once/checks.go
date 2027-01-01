package cache

import (
	"errors"
	"lab"
	"sync"
	"sync/atomic"
	"time"
)

func Checks() {
	slow := func(loads *atomic.Int32) func(string) (string, error) {
		return func(key string) (string, error) {
			loads.Add(1)
			time.Sleep(time.Second)
			return "value of " + key, nil
		}
	}
	lab.Check("It loads once and keeps the value", func(t *lab.T) {
		t.Bubble(func() {
			var loads atomic.Int32
			c := New(slow(&loads))
			for range 3 {
				v, err := c.Get("a")
				t.NoError(err, "Get")
				t.Equal(v, "value of a", `Get("a")`)
			}
			t.Equal(int(loads.Load()), 1, "loads for three calls, one after another")
		})
	})
	lab.Check("100 goroutines, one key: one load, and all get the value", func(t *lab.T) {
		// On the real clock: goroutines that wait for a mutex don't let a bubble's clock go on.
		var loads, good atomic.Int32
		c := New(func(key string) (string, error) {
			loads.Add(1)
			time.Sleep(200 * time.Millisecond)
			return "value of " + key, nil
		})
		var wg sync.WaitGroup
		for range 100 {
			wg.Go(func() {
				if v, err := c.Get("a"); err == nil && v == "value of a" {
					good.Add(1)
				}
			})
		}
		wg.Wait()
		t.Equal(int(loads.Load()), 1, "loads")
		t.Equal(int(good.Load()), 100, "goroutines that got the value")
	})
	lab.Check("Different keys load at the same time", func(t *lab.T) {
		var inside atomic.Int32
		both := make(chan struct{})
		c := New(func(key string) (string, error) {
			if inside.Add(1) == 2 {
				close(both)
			}
			select {
			case <-both:
				return key, nil
			case <-time.After(1500 * time.Millisecond):
				return "", errors.New("alone")
			}
		})
		var wg sync.WaitGroup
		var alone atomic.Bool
		for _, key := range []string{"a", "b"} {
			wg.Go(func() {
				if _, err := c.Get(key); err != nil {
					alone.Store(true)
				}
			})
		}
		wg.Wait()
		t.Ok(!alone.Load(), "While one key was loading, the load of another key had to wait for it.")
	})
	lab.Check("An error is kept too", func(t *lab.T) {
		t.Bubble(func() {
			var loads atomic.Int32
			down := errors.New("database is down")
			c := New(func(string) (string, error) { loads.Add(1); return "", down })
			for range 2 {
				_, err := c.Get("a")
				t.Ok(errors.Is(err, down), "The load failed with %q, but Get returned the error %v.", down, err)
			}
			t.Equal(int(loads.Load()), 1, "loads for two calls")
		})
	})
}
