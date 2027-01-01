package pool

import "sync"

// Process calls work for every item, at most `workers` at a time, and returns the results in order.
func Process(items []string, workers int, work func(item string) int) []int {
	results := make([]int, len(items))
	jobs := make(chan int) // positions in items
	var wg sync.WaitGroup
	for range workers {
		wg.Go(func() {
			for i := range jobs {
				results[i] = work(items[i])
			}
		})
	}
	for i := range items {
		jobs <- i
	}
	close(jobs)
	wg.Wait()
	return results
}
