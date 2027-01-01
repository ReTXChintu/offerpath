package forms

import (
	"errors"
	"lab"
)

func Checks() {
	lab.Check("A valid form gives nil", func(t *lab.T) {
		err := Validate(Form{"Asha", 30})
		if p, ok := err.(*FieldError); ok && p == nil {
			t.Fatalf("Validate returned an error that holds a nil *FieldError. The interface has a type inside, so err != nil is true for the caller.")
		}
		t.Ok(err == nil, "Validate(Form{\"Asha\", 30}) returned an error: %v", err)
	})
	lab.Check("An empty name", func(t *lab.T) {
		err := Validate(Form{"", 30})
		t.Ok(err != nil, "Validate returned nil for a form without a name.")
		t.Equal(err.Error(), "name: is required", "the message")
	})
	lab.Check("Too young", func(t *lab.T) {
		err := Validate(Form{"Asha", 17})
		var f *FieldError
		t.Ok(errors.As(err, &f) && f != nil, "Validate should return a *FieldError for age 17; it returned %v.", err)
		t.Equal(f.Error(), "age: must be 18 or more", "the message")
	})
	lab.Check("Both wrong: the name comes first", func(t *lab.T) {
		err := Validate(Form{"", 5})
		t.Ok(err != nil, "Validate returned nil for a form with two problems.")
		t.Equal(err.Error(), "name: is required", "the message")
	})
}
