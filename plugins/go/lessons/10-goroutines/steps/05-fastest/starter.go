package race

import (
	"errors"
	"time"
)

var (
	ErrTimeout   = errors.New("no answer in time")
	ErrAllFailed = errors.New("all servers failed")
)

// Fastest returns the first good answer.
func Fastest(servers []string, ask func(server string) (string, error), timeout time.Duration) (string, error) {
	results := make(chan string)
	for _, s := range servers {
		go func() {
			text, err := ask(s)
			if err == nil {
				results <- text
			}
		}()
	}
	return <-results, nil
}
