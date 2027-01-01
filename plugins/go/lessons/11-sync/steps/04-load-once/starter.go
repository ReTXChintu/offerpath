package cache

import "sync"

// Cache loads values with a slow function and keeps them.
type Cache struct {
	load func(key string) (string, error)

	mu     sync.Mutex // guards values
	values map[string]string
}

func New(load func(key string) (string, error)) *Cache {
	return &Cache{load: load, values: map[string]string{}}
}

// Get returns the value of a key, and loads it the first time.
func (c *Cache) Get(key string) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if v, ok := c.values[key]; ok {
		return v, nil
	}
	v, err := c.load(key)
	if err != nil {
		return "", err
	}
	c.values[key] = v
	return v, nil
}
