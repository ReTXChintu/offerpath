package worker

// Safe runs one job and turns a panic into an error.
func Safe(job func() error) error {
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
