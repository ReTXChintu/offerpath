package race

import (
	"errors"
	"time"
)

var (
	ErrTimeout   = errors.New("no answer in time")
	ErrAllFailed = errors.New("all servers failed")
)

type answer struct {
	text string
	err  error
}

// Fastest returns the first good answer.
func Fastest(servers []string, ask func(server string) (string, error), timeout time.Duration) (string, error) {
	// A place for every answer, so that a late one never blocks its goroutine.
	answers := make(chan answer, len(servers))
	for _, s := range servers {
		go func() {
			text, err := ask(s)
			answers <- answer{text, err}
		}()
	}
	late := time.After(timeout)
	for range servers {
		select {
		case a := <-answers:
			if a.err == nil {
				return a.text, nil
			}
		case <-late:
			return "", ErrTimeout
		}
	}
	return "", ErrAllFailed
}
