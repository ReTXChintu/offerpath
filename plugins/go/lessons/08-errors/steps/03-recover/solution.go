package worker

import "fmt"

// Safe runs one job and turns a panic into an error.
func Safe(job func() error) (err error) {
	defer func() {
		r := recover()
		if r == nil {
			return
		}
		if cause, ok := r.(error); ok {
			err = fmt.Errorf("job panicked: %w", cause)
		} else {
			err = fmt.Errorf("job panicked: %v", r)
		}
	}()
	return job()
}

// RunAll runs every job and returns their errors in order.
func RunAll(jobs []func() error) []error {
	var errs []error
	for _, job := range jobs {
		errs = append(errs, Safe(job))
	}
	return errs
}
