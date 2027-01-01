package shop

// Pages cuts items into pages of size items; the last one may be shorter.
// A page has no spare capacity, so appending to it never touches the next one.
func Pages(items []string, size int) [][]string {
	var pages [][]string
	for start := 0; start < len(items); start += size {
		end := min(start+size, len(items))
		pages = append(pages, items[start:end:end])
	}
	return pages
}
