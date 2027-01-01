// ==== file: main.go ====
package shop

// Label is "name: price".
func Label(name string, paise int) string {
	return name + ": " // TODO: the price, formatted by package money
}
// ==== file: money/money.go ====
package money

import "fmt"

// split gives the rupees and the rest in paise.
func split(paise int) (int, int) {
	return paise / 100, paise % 100
}

// format writes an amount in paise as rupees.
func format(paise int) string {
	rupees, rest := split(paise)
	return fmt.Sprintf("₹%d.%02d", rupees, rest)
}
