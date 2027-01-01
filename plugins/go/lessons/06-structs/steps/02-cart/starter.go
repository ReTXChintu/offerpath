package shop

type Item struct {
	Name  string
	Price int // in paise
	Qty   int
}

type Cart struct {
	items []Item
}

// Add puts an item into the cart, or raises the quantity of the one with this name.
func (c Cart) Add(name string, price, qty int) {
	for _, it := range c.items {
		if it.Name == name {
			it.Qty += qty
			return
		}
	}
	c.items = append(c.items, Item{name, price, qty})
}

// Total is the price of everything in the cart.
func (c Cart) Total() int {
	total := 0
	for _, it := range c.items {
		total += it.Price
	}
	return total
}

// Items returns what is in the cart.
func (c Cart) Items() []Item {
	return c.items
}
