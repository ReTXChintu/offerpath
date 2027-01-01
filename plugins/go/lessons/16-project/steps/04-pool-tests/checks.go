package thumbs

import (
	"lab"
	"labtest"
)

func Checks() {
	lab.Check("Your tests pass on the correct pool", func(t *lab.T) {
		labtest.MustPass(t)
	})
	for version, mistake := range []string{
		1: "the time limit is ignored",
		2: "Submit waits when the queue is full",
		3: "a job with an error counts as done",
		4: "only one worker runs",
		5: "Close doesn't wait for the jobs",
	} {
		if version == 0 {
			continue
		}
		lab.Check("They catch: "+mistake, func(t *lab.T) {
			labtest.MustCatch(t, func() { labVersion = version })
		})
	}
}
