package worker

import (
	"errors"
	"lab"
	"runtime"
)

func Checks() {
	errDisk := errors.New("disk full")
	lab.Check("A job without a panic keeps its result", func(t *lab.T) {
		err := Safe(func() error { return nil })
		t.Ok(err == nil, "A good job gave the error %v", err)
		err = Safe(func() error { return errDisk })
		t.Ok(errors.Is(err, errDisk), "The job returned %q, but Safe returned %v.", errDisk, err)
	})
	lab.Check("A panic becomes an error", func(t *lab.T) {
		err := Safe(func() error { panic("bad row 7") })
		t.Ok(err != nil, "The job panicked, but Safe returned nil: the panic was swallowed.")
		t.Equal(err.Error(), "job panicked: bad row 7", "the message")
	})
	lab.Check("A panic with an error keeps it inside", func(t *lab.T) {
		err := Safe(func() error { panic(errDisk) })
		t.Ok(errors.Is(err, errDisk), "errors.Is can't find the error that the job panicked with in %v.", err)
		err = Safe(func() error {
			var list []int
			list[len(list)] = 1
			return nil
		})
		var bug runtime.Error
		t.Ok(errors.As(err, &bug), "An index out of range panics with a runtime.Error, but it can't be found in %v.", err)
	})
	lab.Check("RunAll goes on after a panic", func(t *lab.T) {
		ran := 0
		good := func() error { ran++; return nil }
		errs := RunAll([]func() error{good, func() error { panic("boom") }, good, func() error { return errDisk }})
		t.Equal(ran, 2, "the number of good jobs that ran")
		t.Equal(len(errs), 4, "the number of results")
		t.Ok(errs[0] == nil && errs[1] != nil && errs[2] == nil && errs[3] != nil, "The results are %v; the second and the fourth job failed.", errs)
	})
}
