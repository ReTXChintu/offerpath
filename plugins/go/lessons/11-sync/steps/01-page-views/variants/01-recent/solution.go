package search

import (
	"slices"
	"sync"
)

// Recent keeps the last searches, newest first.
type Recent struct {
	max   int
	mu    sync.Mutex // guards items
	items []string
}

func NewRecent(max int) *Recent {
	return &Recent{max: max}
}

// Add puts a search in front and drops the oldest when there are too many.
func (r *Recent) Add(query string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.items = append([]string{query}, r.items...)
	if len(r.items) > r.max {
		r.items = r.items[:r.max]
	}
}

// List returns a copy of the searches, newest first.
func (r *Recent) List() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.items)
}
