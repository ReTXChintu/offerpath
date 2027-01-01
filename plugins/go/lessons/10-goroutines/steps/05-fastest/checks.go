package race

import (
	"errors"
	"lab"
	"time"
)

type labServer struct {
	after time.Duration
	err   error
}

func labAsk(m map[string]labServer) func(string) (string, error) {
	return func(s string) (string, error) {
		time.Sleep(m[s].after)
		return "from " + s, m[s].err
	}
}

func Checks() {
	down := errors.New("down")
	lab.Check("The fastest answer, as soon as it is there", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			got, err := Fastest([]string{"a", "b", "c"}, labAsk(map[string]labServer{"a": {after: 3 * time.Second}, "b": {after: time.Second}, "c": {after: 2 * time.Second}}), 10*time.Second)
			t.NoError(err, "Fastest")
			t.Equal(got, "from b", "the answer")
			t.Equal(time.Since(start), time.Second, "the time it took")
		})
	})
	lab.Check("A server that fails first doesn't win", func(t *lab.T) {
		t.Bubble(func() {
			got, err := Fastest([]string{"a", "b"}, labAsk(map[string]labServer{"a": {after: time.Second, err: down}, "b": {after: 2 * time.Second}}), 10*time.Second)
			t.NoError(err, "Fastest")
			t.Equal(got, "from b", "the answer")
		})
	})
	lab.Check("All fail: ErrAllFailed at once", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			_, err := Fastest([]string{"a", "b"}, labAsk(map[string]labServer{"a": {after: time.Second, err: down}, "b": {after: 2 * time.Second, err: down}}), 10*time.Second)
			t.Ok(errors.Is(err, ErrAllFailed), "Fastest returned the error %v; both servers failed.", err)
			t.Equal(time.Since(start), 2*time.Second, "the time until both had failed")
		})
	})
	lab.Check("Too slow: ErrTimeout, counted from the start", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			_, err := Fastest([]string{"a", "b", "c"}, labAsk(map[string]labServer{"a": {after: 2 * time.Second, err: down}, "b": {after: time.Minute}, "c": {after: time.Minute}}), 3*time.Second)
			t.Ok(errors.Is(err, ErrTimeout), "Fastest returned the error %v; no good answer came within 3 s.", err)
			t.Equal(time.Since(start), 3*time.Second, "the time it took")
		})
	})
}
