package config

import (
	"errors"
	"fmt"
	"strconv"
)

// ErrMissing means that a setting is not there.
var ErrMissing = errors.New("setting is missing")

// Port reads the setting "port" as a number.
func Port(get func(key string) (string, error)) (int, error) {
	text, err := get("port")
	if err != nil {
		return 0, fmt.Errorf("read port: %w", err)
	}
	port, err := strconv.Atoi(text)
	if err != nil {
		return 0, fmt.Errorf("parse port: %w", err)
	}
	return port, nil
}

// Optional says whether the error only means that the setting is missing.
func Optional(err error) bool {
	return errors.Is(err, ErrMissing)
}
