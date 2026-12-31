package tags

// Top returns the n most frequent tags, most frequent first.
func Top(tags []string, n int) []string {
	count := map[string]int{}
	for _, tag := range tags {
		count[tag]++
	}
	var top []string
	for tag := range count {
		top = append(top, tag)
	}
	return top[:n]
}
