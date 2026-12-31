package api

import (
	"errors"
	"fmt"
	"lab"
)

var _ error = &APIError{Status: 1, Err: nil}

func Checks() {
	overload := errors.New("overloaded")
	call := func(status int, err error) error { return Call(func() (int, error) { return status, err }) }
	lab.Check("No error for a good answer", func(t *lab.T) {
		err := call(200, nil)
		t.Ok(err == nil, "send worked, but Call returned the error %v", err)
	})
	lab.Check("The message has the status and the cause", func(t *lab.T) {
		err := call(503, overload)
		t.Ok(err != nil, "send failed, but Call returned nil.")
		t.Equal(err.Error(), "api answered 503: overloaded", "the message")
	})
	lab.Check("The caller can get the status and the cause out", func(t *lab.T) {
		err := fmt.Errorf("sync jobs: %w", call(503, overload))
		var e *APIError
		t.Ok(errors.As(err, &e), "errors.As finds no *APIError in %q.", err)
		t.Equal(e.Status, 503, "Status")
		t.Ok(errors.Is(err, overload), "errors.Is can't find the cause: APIError doesn't show what it wraps.")
	})
	lab.Check("Retryable: 429 and 5xx, also when wrapped", func(t *lab.T) {
		for _, status := range []int{429, 500, 503} {
			t.Equal(Retryable(call(status, overload)), true, "Retryable for status %d", status)
		}
		t.Equal(Retryable(fmt.Errorf("sync jobs: %w", call(503, overload))), true, "Retryable for a wrapped 503")
		t.Equal(Retryable(call(404, overload)), false, "Retryable for status 404")
	})
	lab.Check("Other errors, and nil, are not retryable", func(t *lab.T) {
		t.Equal(Retryable(overload), false, "Retryable for an error that is no APIError")
		t.Equal(Retryable(nil), false, "Retryable(nil)")
	})
}
