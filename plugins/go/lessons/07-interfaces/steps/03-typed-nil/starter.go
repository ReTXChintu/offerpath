package forms

type FieldError struct{ Field, Problem string }

func (e *FieldError) Error() string { return e.Field + ": " + e.Problem }

type Form struct {
	Name string
	Age  int
}

// Validate returns the first problem of the form, or nil.
func Validate(f Form) error {
	var problem *FieldError
	if f.Name == "" {
		problem = &FieldError{"name", "is required"}
	}
	if f.Age < 18 {
		problem = &FieldError{"age", "must be 18 or more"}
	}
	return problem
}
