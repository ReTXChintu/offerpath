package shop

import "lab"

func Checks() {
	lab.Check("The cart keeps what is added", func(t *lab.T) {
		var c Cart
		c.Add("tea", 200, 1)
		c.Add("pen", 50, 2)
		t.Equal(c.Items(), []Item{{"tea", 200, 1}, {"pen", 50, 2}}, "Items() after adding tea and pens")
	})
	lab.Check("The same name again raises the quantity", func(t *lab.T) {
		var c Cart
		c.Add("tea", 200, 1)
		c.Add("pen", 50, 1)
		c.Add("tea", 200, 2)
		t.Equal(c.Items(), []Item{{"tea", 200, 3}, {"pen", 50, 1}}, "Items() after adding tea twice")
	})
	lab.Check("Total counts the quantities", func(t *lab.T) {
		var c Cart
		t.Equal(c.Total(), 0, "the total of an empty cart")
		c.Add("tea", 200, 3)
		c.Add("pen", 50, 2)
		t.Equal(c.Total(), 700, "3 × 200 + 2 × 50")
	})
	lab.Check("Changing the result of Items leaves the cart alone", func(t *lab.T) {
		var c Cart
		c.Add("tea", 200, 1)
		items := c.Items()
		t.Equal(len(items), 1, "the number of items")
		items[0].Price = 1
		t.Equal(c.Total(), 200, "the total after the caller changed its own list")
	})
}
