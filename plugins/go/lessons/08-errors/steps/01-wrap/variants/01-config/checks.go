package config

import (
	"errors"
	"lab"
	"strconv"
	"strings"
)

func Checks() {
	give := func(text string, err error) func(string) (string, error) {
		return func(string) (string, error) { return text, err }
	}
	lab.Check("A good port", func(t *lab.T) {
		n, err := Port(give("8080", nil))
		t.NoError(err, "Port")
		t.Equal(n, 8080, "the port")
	})
	lab.Check("A failing get: context and cause", func(t *lab.T) {
		_, err := Port(give("", ErrMissing))
		t.Ok(err != nil, "get failed, but Port returned no error.")
		t.Equal(err.Error(), "read port: setting is missing", "the message")
		t.Ok(errors.Is(err, ErrMissing), "errors.Is(err, ErrMissing) is false: only the text was copied.")
	})
	lab.Check("Not a number: context and cause", func(t *lab.T) {
		_, err := Port(give("eighty", nil))
		t.Ok(err != nil, "\"eighty\" is no number, but Port returned no error.")
		t.Ok(strings.HasPrefix(err.Error(), "parse port: "), "The message is %q; it should start with \"parse port: \".", err)
		t.Ok(errors.Is(err, strconv.ErrSyntax), "The error of strconv.Atoi can't be found inside %q.", err)
	})
	lab.Check("Optional looks through the wrapping", func(t *lab.T) {
		_, err := Port(give("", ErrMissing))
		t.Equal(Optional(err), true, "Optional of Port's error for a missing setting")
		t.Equal(Optional(errors.New("disk error")), false, "Optional of another error")
		t.Equal(Optional(nil), false, "Optional(nil)")
	})
}
