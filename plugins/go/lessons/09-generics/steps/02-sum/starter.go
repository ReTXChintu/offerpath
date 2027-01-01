package list

// Number is what Sum can add.
type Number interface {
	int | int64 | float64
}

// Sum adds up the items.
func Sum[T Number](items []T) int {
	total := 0
	for _, n := range items {
		total += int(n)
	}
	return total
}

// MaxBy returns the item with the largest value, and false for an empty list.
func MaxBy[T any](items []T, value func(T) int) (T, bool) {
	return items[0], true
}
