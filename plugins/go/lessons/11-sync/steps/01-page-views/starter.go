package stats

// Views counts page views. Many goroutines use one Views at the same time.
type Views struct {
	count map[string]int
}

func NewViews() *Views {
	return &Views{count: map[string]int{}}
}

// Hit counts one view of a page.
func (v *Views) Hit(page string) {
	v.count[page]++
}

// Get returns the number of views of a page.
func (v *Views) Get(page string) int {
	return v.count[page]
}

// Snapshot returns all counts.
func (v *Views) Snapshot() map[string]int {
	return v.count
}
