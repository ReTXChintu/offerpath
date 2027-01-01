package shop

import (
	"lab"
	"labtest"
	"strings"
)

func Checks() {
	lab.Check("Your test passes on the correct Fee", func(t *lab.T) {
		labtest.MustPass(t)
	})
	lab.Check("At least five cases, each a subtest", func(t *lab.T) {
		_, out := labtest.Run()
		n := 0
		for line := range strings.Lines(out) {
			if strings.HasPrefix(line, "    --- PASS: ") {
				n++
			}
		}
		t.Ok(n >= 5, "%d subtests ran and passed. Give each case of the table a t.Run.", n)
	})
	for version, mistake := range []string{
		1: "a negative total is no error",
		2: "500 is not free yet",
		3: "a large express order is not free",
		4: "a city costs as much as elsewhere",
		5: "express adds 40 instead of doubling",
	} {
		if version == 0 {
			continue
		}
		lab.Check("It catches: "+mistake, func(t *lab.T) {
			labtest.MustCatch(t, func() { labVersion = version })
		})
	}
}
