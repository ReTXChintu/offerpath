package shop

// Pages cuts items into pages of size items; the last one may be shorter.
func Pages(items []string, size int) [][]string {
	var pages [][]string
	for start := 0; start < len(items); start += size {
		pages = append(pages, items[start:start+size])
	}
	return pages
}
