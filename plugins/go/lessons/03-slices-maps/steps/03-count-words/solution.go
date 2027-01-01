package tags

import (
	"cmp"
	"maps"
	"slices"
)

// Top returns the n most frequent tags, most frequent first, then by name.
func Top(tags []string, n int) []string {
	count := map[string]int{}
	for _, tag := range tags {
		count[tag]++
	}
	top := slices.SortedFunc(maps.Keys(count), func(a, b string) int {
		return cmp.Or(cmp.Compare(count[b], count[a]), cmp.Compare(a, b))
	})
	return top[:min(n, len(top))]
}
