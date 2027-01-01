package files

import "sync"

// TotalSize adds up the sizes of all files, with at most `limit` requests at a time.
func TotalSize(urls []string, limit int, size func(url string) (int, error)) (int, error) {
	var (
		wg    sync.WaitGroup
		mu    sync.Mutex // guards total and first
		total int
		first error
	)
	places := make(chan struct{}, limit)
	for _, url := range urls {
		places <- struct{}{} // waits while all places are taken
		wg.Go(func() {
			defer func() { <-places }()
			n, err := size(url)
			mu.Lock()
			defer mu.Unlock()
			total += n
			if first == nil {
				first = err
			}
		})
	}
	wg.Wait()
	if first != nil {
		return 0, first
	}
	return total, nil
}
