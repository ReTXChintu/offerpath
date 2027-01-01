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
		wantErr       bool
	}{
		{"city", 100, true, false, 40, false},
		{"elsewhere", 100, false, false, 80, false},
		{"express in a city", 100, true, true, 80, false},
		{"express elsewhere", 100, false, true, 160, false},
		{"just below the limit", 499, true, false, 40, false},
		{"at the limit", 500, true, false, 0, false},
		{"free express", 900, false, true, 0, false},
		{"nothing ordered yet", 0, true, false, 40, false},
		{"negative", -1, true, false, 0, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Fee(tt.total, tt.city, tt.express)
			if (err != nil) != tt.wantErr {
				t.Fatalf("Fee(%d, %t, %t) error = %v, want an error: %t", tt.total, tt.city, tt.express, err, tt.wantErr)
			}
			if got != tt.want {
				t.Errorf("Fee(%d, %t, %t) = %d, want %d", tt.total, tt.city, tt.express, got, tt.want)
			}
		})
	}
}
