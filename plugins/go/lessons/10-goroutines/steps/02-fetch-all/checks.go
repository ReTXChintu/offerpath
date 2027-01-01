package fetch

import (
	"errors"
	"fmt"
	"lab"
	"sync/atomic"
	"time"
)

func Checks() {
	lab.Check("The texts come in the order of the urls", func(t *lab.T) {
		t.Bubble(func() {
			// The first one is the slowest.
			got, err := FetchAll(func(url string) (string, error) {
				time.Sleep(time.Duration(10-len(url)) * time.Second)
				return "text of " + url, nil
			}, []string{"a", "bb", "ccc"})
			t.NoError(err, "FetchAll")
			t.Equal(got, []string{"text of a", "text of bb", "text of ccc"}, "FetchAll of a, bb and ccc")
		})
	})
	lab.Check("All at the same time: 50 pages of 1 s take 1 s", func(t *lab.T) {
		t.Bubble(func() {
			urls := make([]string, 50)
			for i := range urls {
				urls[i] = fmt.Sprint(i)
			}
			start := time.Now()
			got, err := FetchAll(func(url string) (string, error) {
				time.Sleep(time.Second)
				return url, nil
			}, urls)
			t.NoError(err, "FetchAll")
			t.Equal(got, urls, "the texts of 50 pages")
			t.Equal(time.Since(start), time.Second, "the time it took")
		})
	})
	lab.Check("A failure is returned when all have finished", func(t *lab.T) {
		t.Bubble(func() {
			down := errors.New("host is down")
			var finished atomic.Int32
			got, err := FetchAll(func(url string) (string, error) {
				defer finished.Add(1)
				if url == "bad" {
					return "", down
				}
				time.Sleep(time.Second)
				return url, nil
			}, []string{"a", "bad", "c"})
			t.Ok(errors.Is(err, down), "One page failed with %q, but FetchAll returned the error %v.", down, err)
			t.Ok(got == nil, "With an error the texts should be nil; they are %v.", got)
			t.Equal(int(finished.Load()), 3, "fetches that had finished when FetchAll returned")
		})
	})
	lab.Check("An empty list", func(t *lab.T) {
		t.Bubble(func() {
			got, err := FetchAll(func(url string) (string, error) { return "", errors.New("called") }, nil)
			t.NoError(err, "FetchAll of nothing")
			t.Equal(len(got), 0, "the number of texts")
		})
	})
}
