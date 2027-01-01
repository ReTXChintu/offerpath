package shop

import (
	"lab"
	"shop/money"
)

func Checks() {
	lab.Check("Other packages can use money.Format", func(t *lab.T) {
		t.Equal(money.Format(1250), "₹12.50", "money.Format(1250)")
		t.Equal(money.Format(5), "₹0.05", "money.Format(5)")
	})
	lab.Check("Label uses it", func(t *lab.T) {
		t.Equal(Label("Tea", 1250), "Tea: ₹12.50", `Label("Tea", 1250)`)
		t.Equal(Label("Pen", 1005), "Pen: ₹10.05", `Label("Pen", 1005)`)
	})
}
