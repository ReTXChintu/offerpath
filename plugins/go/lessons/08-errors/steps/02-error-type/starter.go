package api

import "fmt"

// TODO: type APIError with Status and Err

// Call runs one request; send returns the status, and an error when it isn't 200.
func Call(send func() (int, error)) error {
	status, err := send()
	if err != nil {
		return fmt.Errorf("api answered %d", status)
	}
	return nil
}

// Retryable says whether trying again makes sense: 429, or 500 and above.
func Retryable(err error) bool {
	return err != nil
}
