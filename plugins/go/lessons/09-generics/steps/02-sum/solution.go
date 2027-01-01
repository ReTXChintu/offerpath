package list

import "cmp"

// Number is what Sum can add, also types built on these.
type Number interface {
	~int | ~int64 | ~float64
}

// Sum adds up the items.
func Sum[T Number](items []T) T {
	var total T
	for _, n := range items {
		total += n
	}
	return total
}

// MaxBy returns the item with the largest value, and false for an empty list.
func MaxBy[T any, V cmp.Ordered](items []T, value func(T) V) (T, bool) {
	var best T
	if len(items) == 0 {
		return best, false
	}
	best = items[0]
	top := value(best)
	for _, item := range items[1:] {
		if v := value(item); v > top {
			best, top = item, v
		}
	}
	return best, true
}
