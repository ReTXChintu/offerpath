package jobs

// Status says how far a background job is. Its zero value is "unknown".
type Status int

const (
	Queued Status = iota + 1
	Running
	Finished
)

// String makes fmt print a word instead of a number.
func (s Status) String() string {
	switch s {
	case Queued:
		return "queued"
	case Running:
		return "running"
	case Finished:
		return "finished"
	default:
		return "unknown"
	}
}

// Active says whether the job still has work to do.
func Active(s Status) bool {
	return s == Queued || s == Running
}
