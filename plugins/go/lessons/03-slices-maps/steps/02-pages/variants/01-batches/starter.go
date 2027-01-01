package db

// Batches splits ids into parts of at most limit ids.
func Batches(ids []int, limit int) [][]int {
	var out [][]int
	var batch []int
	for _, id := range ids {
		batch = append(batch, id)
		if len(batch) == limit {
			out = append(out, batch)
			batch = nil
		}
	}
	return out
}
