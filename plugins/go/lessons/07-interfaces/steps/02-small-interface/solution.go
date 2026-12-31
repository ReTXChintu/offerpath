package remind

import "errors"

// SMTPClient is the real mail client. Leave it as it is.
type SMTPClient struct{ Host string }

func (c *SMTPClient) Connect() error { return errors.New("no mail server here") }
func (c *SMTPClient) Quit() error    { return nil }
func (c *SMTPClient) Send(to, subject string) error {
	return c.Connect()
}

// Mailer is what Remind needs from a mail client.
type Mailer interface {
	Send(to, subject string) error
}

// Remind mails every address and returns how many mails were sent, and the first error.
func Remind(mailer Mailer, addresses []string) (int, error) {
	sent := 0
	var first error
	for _, to := range addresses {
		if err := mailer.Send(to, "Your interview is tomorrow"); err != nil {
			if first == nil {
				first = err
			}
			continue
		}
		sent++
	}
	return sent, first
}
