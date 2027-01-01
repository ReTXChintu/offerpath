package api

import (
	"errors"
	"fmt"
)

// APIError is an answer of the API that isn't 200.
type APIError struct {
	Status int
	Err    error
}

func (e *APIError) Error() string { return fmt.Sprintf("api answered %d: %v", e.Status, e.Err) }

// Unwrap lets errors.Is and errors.As look at the cause.
func (e *APIError) Unwrap() error { return e.Err }

// Call runs one request; send returns the status, and an error when it isn't 200.
func Call(send func() (int, error)) error {
	status, err := send()
	if err != nil {
		return &APIError{Status: status, Err: err}
	}
	return nil
}

// Retryable says whether trying again makes sense: 429, or 500 and above.
func Retryable(err error) bool {
	var apiErr *APIError
	if !errors.As(err, &apiErr) {
		return false
	}
	return apiErr.Status == 429 || apiErr.Status >= 500
}
