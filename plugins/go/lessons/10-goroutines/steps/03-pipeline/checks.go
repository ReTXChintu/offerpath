package pipeline

import (
	"lab"
	"strings"
	"time"
)

func labCollect(ch <-chan string) []string {
	var got []string
	for line := range ch {
		got = append(got, line)
	}
	return got
}

func Checks() {
	lab.Check("Lines sends the lines and then ends", func(t *lab.T) {
		t.Bubble(func() {
			t.Equal(labCollect(Lines("go\n\n  node \nsql")), []string{"go", "node", "sql"}, "the lines")
		})
	})
	lab.Check("An empty text ends at once", func(t *lab.T) {
		t.Bubble(func() {
			t.Equal(len(labCollect(Lines(""))), 0, "the number of lines")
		})
	})
	lab.Check("Both stages together", func(t *lab.T) {
		t.Bubble(func() {
			t.Equal(labCollect(Upper(Lines("go\nnode"))), []string{"GO", "NODE"}, "Upper(Lines(…))")
		})
	})
	lab.Check("Upper passes a line on without waiting for the next", func(t *lab.T) {
		t.Bubble(func() {
			in := make(chan string)
			out := Upper(in)
			go func() {
				in <- "first"
				time.Sleep(time.Hour)
				in <- "second"
				close(in)
			}()
			start := time.Now()
			t.Equal(<-out, "FIRST", "the first line")
			t.Equal(time.Since(start), time.Duration(0), "the time until it came out")
			t.Equal(labCollect(out), []string{"SECOND"}, "the rest")
		})
	})
	lab.Check("A long text works too", func(t *lab.T) {
		t.Bubble(func() {
			t.Equal(len(labCollect(Upper(Lines(strings.Repeat("x\n", 5000))))), 5000, "the number of lines")
		})
	})
}
