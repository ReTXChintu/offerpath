package fetch

import (
	"errors"
	"sync"
)

// FetchAll gets all pages at the same time and returns their texts in the order of the urls.
func FetchAll(fetch func(url string) (string, error), urls []string) ([]string, error) {
	texts := make([]string, len(urls))
	errs := make([]error, len(urls))
	var wg sync.WaitGroup
	for i, url := range urls {
		wg.Go(func() {
			texts[i], errs[i] = fetch(url)
		})
	}
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		return nil, err
	}
	return texts, nil
}
