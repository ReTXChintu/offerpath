package db

// Batches splits ids into parts of at most limit ids, which share the list's memory.
func Batches(ids []int, limit int) [][]int {
	var out [][]int
	for len(ids) > 0 {
		n := min(limit, len(ids))
		out = append(out, ids[:n:n])
		ids = ids[n:]
	}
	return out
}
