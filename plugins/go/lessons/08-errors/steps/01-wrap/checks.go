package profile

import (
	"errors"
	"fmt"
	"lab"
)

type labStore func(id int) (string, error)

func (s labStore) Name(id int) (string, error) { return s(id) }

func Checks() {
	refused := errors.New("connection refused")
	fails := func(err error) error {
		_, got := LoadProfile(labStore(func(int) (string, error) { return "", err }), 7)
		return got
	}
	lab.Check("A user who exists", func(t *lab.T) {
		text, err := LoadProfile(labStore(func(int) (string, error) { return "Asha", nil }), 7)
		t.NoError(err, "LoadProfile")
		t.Equal(text, "Profile of Asha", "the text")
	})
	lab.Check("The message says what was being done, and why it failed", func(t *lab.T) {
		err := fails(refused)
		t.Ok(err != nil, "The store failed, but LoadProfile returned no error.")
		t.Equal(err.Error(), "load profile 7: connection refused", "the message")
	})
	lab.Check("The cause is still inside", func(t *lab.T) {
		err := fails(refused)
		t.Ok(errors.Is(err, refused), "errors.Is can't find the store's error inside %q any more: only its text was copied, or not even that.", err)
		err = fails(fmt.Errorf("query users: %w", ErrNotFound))
		t.Ok(errors.Is(err, ErrNotFound), "errors.Is(err, ErrNotFound) is false for %q.", err)
	})
	lab.Check("StatusFor: 200, 404 or 500", func(t *lab.T) {
		t.Equal(StatusFor(nil), 200, "StatusFor(nil)")
		t.Equal(StatusFor(ErrNotFound), 404, "StatusFor(ErrNotFound)")
		t.Equal(StatusFor(fmt.Errorf("load profile 7: %w", ErrNotFound)), 404, "StatusFor of a wrapped ErrNotFound")
		t.Equal(StatusFor(refused), 500, "StatusFor of another error")
		t.Equal(StatusFor(errors.New("user not found")), 500, "StatusFor of an error that only has the same text")
	})
}
