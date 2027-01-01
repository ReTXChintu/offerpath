package api

import (
	"lab"
	"labtest"
)

func Checks() {
	lab.Check("Your tests pass on the correct handler", func(t *lab.T) {
		labtest.MustPass(t)
	})
	for version, mistake := range []string{
		1: "a request without a user is let in",
		2: "all users share one quota",
		3: "nobody is ever stopped",
		4: "429 without Retry-After",
		5: "the number of calls left is one too high",
		6: "no Content-Type",
	} {
		if version == 0 {
			continue
		}
		lab.Check("They catch: "+mistake, func(t *lab.T) {
			labtest.MustCatch(t, func() { labVersion = version })
		})
	}
}
