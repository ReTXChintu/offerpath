package cache

import "sync"

// Cache loads values with a slow function and keeps them.
type Cache struct {
	load func(key string) (string, error)

	mu      sync.Mutex // guards entries; never held while loading
	entries map[string]func() (string, error)
}

func New(load func(key string) (string, error)) *Cache {
	return &Cache{load: load, entries: map[string]func() (string, error){}}
}

// Get returns the value of a key, and loads it the first time.
func (c *Cache) Get(key string) (string, error) {
	return c.entry(key)()
}

// entry finds or makes the function that loads a key once.
func (c *Cache) entry(key string) func() (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	get, ok := c.entries[key]
	if !ok {
		get = sync.OnceValues(func() (string, error) { return c.load(key) })
		c.entries[key] = get
	}
	return get
}
