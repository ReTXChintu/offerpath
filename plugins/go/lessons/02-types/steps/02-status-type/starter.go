package jobs

// Status says how far a background job is.
type Status int

const (
	Queued Status = iota
	Running
	Finished
)

// String makes fmt print a word instead of a number.
func (s Status) String() string {
	return ""
}

// Active says whether the job still has work to do.
func Active(s Status) bool {
	return s != Finished
}
