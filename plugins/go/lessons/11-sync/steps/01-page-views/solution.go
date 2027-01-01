package stats

import (
	"maps"
	"sync"
)

// Views counts page views. Many goroutines use one Views at the same time.
type Views struct {
	mu    sync.Mutex // guards count
	count map[string]int
}

func NewViews() *Views {
	return &Views{count: map[string]int{}}
}

// Hit counts one view of a page.
func (v *Views) Hit(page string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.count[page]++
}

// Get returns the number of views of a page.
func (v *Views) Get(page string) int {
	v.mu.Lock()
	defer v.mu.Unlock()
	return v.count[page]
}

// Snapshot returns a copy of all counts.
func (v *Views) Snapshot() map[string]int {
	v.mu.Lock()
	defer v.mu.Unlock()
	return maps.Clone(v.count)
}
