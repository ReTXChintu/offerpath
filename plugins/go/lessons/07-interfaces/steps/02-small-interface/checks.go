package remind

import (
	"errors"
	"lab"
	"slices"
)

type labMailer struct {
	bad  map[string]error
	sent []string
}

func (m *labMailer) Send(to, subject string) error {
	if err := m.bad[to]; err != nil {
		return err
	}
	m.sent = append(m.sent, to)
	return nil
}

var (
	_ Mailer = (*SMTPClient)(nil)
	_ Mailer = (*labMailer)(nil) // Send is all that Remind needs
)

func Checks() {
	lab.Check("Remind works with a small fake", func(t *lab.T) {
		m := &labMailer{}
		n, err := Remind(m, []string{"a@x.in", "b@x.in"})
		t.NoError(err, "Remind")
		t.Equal(n, 2, "the number of mails sent")
		t.Equal(m.sent, []string{"a@x.in", "b@x.in"}, "the addresses")
	})
	lab.Check("A failure doesn't stop the others", func(t *lab.T) {
		one, two := errors.New("mailbox full"), errors.New("no such user")
		m := &labMailer{bad: map[string]error{"b@x.in": one, "c@x.in": two}}
		n, err := Remind(m, []string{"a@x.in", "b@x.in", "c@x.in", "d@x.in"})
		t.Equal(n, 2, "the number of mails sent (two of four fail)")
		t.Ok(slices.Contains(m.sent, "d@x.in"), "The address after the failing ones got no mail.")
		t.Ok(errors.Is(err, one), "Remind should return the first error, %q; it returned %v.", one, err)
	})
	lab.Check("The real client still fits", func(t *lab.T) {
		n, err := Remind(&SMTPClient{}, []string{"a@x.in"})
		t.Equal(n, 0, "the number of mails sent without a mail server")
		t.Ok(err != nil, "The real client failed, but Remind returned no error.")
	})
}
