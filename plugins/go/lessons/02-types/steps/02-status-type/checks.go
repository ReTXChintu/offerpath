package jobs

import (
	"fmt"
	"lab"
)

func Checks() {
	lab.Check("Three different values, and none is the zero value", func(t *lab.T) {
		var zero Status
		t.Ok(Queued != Running && Running != Finished && Queued != Finished, "Two of the constants have the same value.")
		t.Ok(Queued != zero && Running != zero && Finished != zero,
			"One of the constants is the zero value, so a job whose status was never set looks as if it had that status.")
	})
	lab.Check("fmt prints the words", func(t *lab.T) {
		t.Equal(fmt.Sprint(Queued), "queued", "fmt.Sprint(Queued)")
		t.Equal(fmt.Sprint(Running), "running", "fmt.Sprint(Running)")
		t.Equal(fmt.Sprintf("%v", Finished), "finished", `fmt.Sprintf("%%v", Finished)`)
	})
	lab.Check(`Everything else is "unknown"`, func(t *lab.T) {
		var forgotten Status
		t.Equal(forgotten.String(), "unknown", "the zero value's String()")
	})
	lab.Check("Active: queued and running only", func(t *lab.T) {
		var forgotten Status
		t.Equal(Active(Queued), true, "Active(Queued)")
		t.Equal(Active(Running), true, "Active(Running)")
		t.Equal(Active(Finished), false, "Active(Finished)")
		t.Equal(Active(forgotten), false, "Active of a status that was never set")
	})
}
