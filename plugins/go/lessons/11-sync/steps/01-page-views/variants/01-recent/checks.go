package search

import (
	"lab"
	"sync"
)

func Checks() {
	lab.Check("The newest first, at most max", func(t *lab.T) {
		r := NewRecent(2)
		r.Add("go")
		r.Add("node")
		r.Add("sql")
		t.Equal(r.List(), []string{"sql", "node"}, "List() after go, node and sql with max 2")
	})
	lab.Check("Many goroutines add, none is lost", func(t *lab.T) {
		r := NewRecent(1000)
		var wg sync.WaitGroup
		for range 20 {
			wg.Go(func() {
				for range 10 {
					r.Add("q")
				}
			})
		}
		wg.Wait()
		t.Equal(len(r.List()), 200, "the number of searches")
	})
	lab.Check("Reading while others write", func(t *lab.T) {
		r := NewRecent(5)
		var wg sync.WaitGroup
		for i := range 10 {
			wg.Go(func() {
				for range 30 {
					if i%2 == 0 {
						r.Add("q")
					} else {
						r.List()
					}
				}
			})
		}
		wg.Wait()
		t.Equal(len(r.List()), 5, "the number of searches")
	})
	lab.Check("The list is the caller's own", func(t *lab.T) {
		r := NewRecent(5)
		r.Add("go")
		list := r.List()
		t.Equal(len(list), 1, "the number of searches")
		list[0] = "changed"
		t.Equal(r.List(), []string{"go"}, "List() after the caller changed its slice")
	})
}
