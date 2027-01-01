package shop

import "slices"

type Item struct {
	Name  string
	Price int // in paise
	Qty   int
}

// Cart is ready to use at its zero value.
type Cart struct {
	items []Item
}

// Add puts an item into the cart, or raises the quantity of the one with this name.
func (c *Cart) Add(name string, price, qty int) {
	for i := range c.items {
		if c.items[i].Name == name {
			c.items[i].Qty += qty
			return
		}
	}
	c.items = append(c.items, Item{name, price, qty})
}

// Total is the price of everything in the cart.
func (c *Cart) Total() int {
	total := 0
	for _, it := range c.items {
		total += it.Price * it.Qty
	}
	return total
}

// Items returns a copy of what is in the cart.
func (c *Cart) Items() []Item {
	return slices.Clone(c.items)
}
