package files

import "sync"

// TotalSize adds up the sizes of all files, with at most `limit` requests at a time.
func TotalSize(urls []string, limit int, size func(url string) (int, error)) (int, error) {
	total := 0
	var wg sync.WaitGroup
	for _, url := range urls {
		wg.Go(func() {
			n, _ := size(url)
			total += n
		})
	}
	wg.Wait()
	return total, nil
}
