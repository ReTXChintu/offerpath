package stats

import (
	"lab"
	"sync"
)

func labTogether(n int, f func(i int)) {
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := range n {
		wg.Go(func() {
			<-start
			f(i)
		})
	}
	close(start)
	wg.Wait()
}

func Checks() {
	lab.Check("It counts", func(t *lab.T) {
		v := NewViews()
		v.Hit("/")
		v.Hit("/")
		v.Hit("/jobs")
		t.Equal(v.Get("/"), 2, `Get("/")`)
		t.Equal(v.Get("/jobs"), 1, `Get("/jobs")`)
		t.Equal(v.Get("/none"), 0, `Get("/none")`)
	})
	lab.Check("2000 hits from 20 goroutines, none lost", func(t *lab.T) {
		v := NewViews()
		labTogether(20, func(int) {
			for range 100 {
				v.Hit("/")
			}
		})
		t.Equal(v.Get("/"), 2000, `Get("/")`)
	})
	lab.Check("Reading while others write", func(t *lab.T) {
		v := NewViews()
		labTogether(10, func(i int) {
			for range 50 {
				if i%2 == 0 {
					v.Hit("/")
				} else {
					v.Get("/")
				}
			}
		})
		t.Equal(v.Get("/"), 250, `Get("/")`)
	})
	lab.Check("A snapshot is the caller's own", func(t *lab.T) {
		v := NewViews()
		v.Hit("/")
		snap := v.Snapshot()
		snap["/"] = 99
		t.Equal(v.Get("/"), 1, `Get("/") after the caller changed its snapshot`)
	})
	lab.Check("Taking snapshots while others write", func(t *lab.T) {
		v := NewViews()
		labTogether(10, func(i int) {
			for range 50 {
				if i%2 == 0 {
					v.Hit("/")
					continue
				}
				total := 0
				for _, n := range v.Snapshot() {
					total += n
				}
			}
		})
	})
}
