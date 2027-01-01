// ==== file: fee.go ====
package shop

import "errors"

// Fee is the delivery fee for an order in rupees.
func Fee(total int, city, express bool) (int, error) {
	if total < 0 {
		return 0, errors.New("the total is negative")
	}
	if total >= 500 {
		return 0, nil
	}
	fee := 80
	if city {
		fee = 40
	}
	if express {
		fee *= 2
	}
	return fee, nil
}
// ==== file: fee_test.go ====
package shop

import "testing"

func TestFee(t *testing.T) {
	tests := []struct {
		name          string
		total         int
		city, express bool
		want          int
	}{
		{"city", 100, true, false, 40},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, _ := Fee(tt.total, tt.city, tt.express)
			if got != tt.want {
				t.Errorf("Fee(%d, %t, %t) = %d, want %d", tt.total, tt.city, tt.express, got, tt.want)
			}
		})
	}
}
