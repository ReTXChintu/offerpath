package pool

// Process calls work for every item, at most `workers` at a time, and returns the results in order.
func Process(items []string, workers int, work func(item string) int) []int {
	results := make([]int, len(items))
	for i, item := range items {
		results[i] = work(item)
	}
	return results
}
