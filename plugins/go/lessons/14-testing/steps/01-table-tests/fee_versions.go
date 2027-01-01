package shop

import "errors"

// labVersion is the version of Fee that runs: 0 is the correct one.
var labVersion int

func Fee(total int, city, express bool) (int, error) {
	if total < 0 {
		if labVersion == 1 {
			return 0, nil
		}
		return 0, errors.New("the total is negative")
	}
	limit := 500
	if labVersion == 2 {
		limit = 501
	}
	if total >= limit && !(labVersion == 3 && express) {
		return 0, nil
	}
	fee := 80
	if city && labVersion != 4 {
		fee = 40
	}
	if express {
		if labVersion == 5 {
			fee += 40
		} else {
			fee *= 2
		}
	}
	return fee, nil
}
