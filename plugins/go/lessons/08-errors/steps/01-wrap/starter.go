package profile

import "errors"

// ErrNotFound means that there is no such user.
var ErrNotFound = errors.New("user not found")

// Store finds a user's name.
type Store interface {
	Name(id int) (string, error)
}

// LoadProfile returns the text for the profile page.
func LoadProfile(s Store, id int) (string, error) {
	name, err := s.Name(id)
	if err != nil {
		return "", errors.New("something went wrong")
	}
	return "Profile of " + name, nil
}

// StatusFor is the HTTP status for an error of LoadProfile.
func StatusFor(err error) int {
	if err == ErrNotFound {
		return 404
	}
	return 500
}
