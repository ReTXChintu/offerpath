package pool

import (
	"lab"
	"strings"
	"sync/atomic"
	"time"
)

type labWork struct {
	running, most atomic.Int32
}

// do takes one second per character and returns the length.
func (w *labWork) do(item string) int {
	n := w.running.Add(1)
	defer w.running.Add(-1)
	for {
		most := w.most.Load()
		if n <= most || w.most.CompareAndSwap(most, n) {
			break
		}
	}
	time.Sleep(time.Duration(len(item)) * time.Second)
	return len(item)
}

func Checks() {
	lab.Check("The results are in the order of the items", func(t *lab.T) {
		t.Bubble(func() {
			w := &labWork{}
			t.Equal(Process([]string{"aaaa", "b", "cc", "ddd"}, 3, w.do), []int{4, 1, 2, 3}, "the results")
		})
	})
	lab.Check("Never more than `workers` at a time", func(t *lab.T) {
		t.Bubble(func() {
			w := &labWork{}
			Process(strings.Fields(strings.Repeat("a ", 40)), 4, w.do)
			t.Ok(w.most.Load() <= 4, "With 4 workers, %d items were worked on at the same time.", w.most.Load())
		})
	})
	lab.Check("All workers stay busy", func(t *lab.T) {
		t.Bubble(func() {
			w := &labWork{}
			start := time.Now()
			Process(strings.Fields(strings.Repeat("a ", 40)), 4, w.do)
			t.Equal(time.Since(start), 10*time.Second, "40 items of 1 s with 4 workers")
			start = time.Now()
			// Groups that wait for their slowest item would need 10 s here.
			Process([]string{"aaaaaaaaa", "b", "b", "b", "b", "b", "b", "b", "b", "b"}, 2, w.do)
			t.Equal(time.Since(start), 9*time.Second, "one item of 9 s and nine of 1 s with 2 workers")
		})
	})
	lab.Check("Fewer items than workers, and none at all", func(t *lab.T) {
		t.Bubble(func() {
			w := &labWork{}
			t.Equal(Process([]string{"a"}, 8, w.do), []int{1}, "the results for one item and 8 workers")
			t.Equal(len(Process(nil, 8, w.do)), 0, "the number of results for no items")
		})
	})
}
