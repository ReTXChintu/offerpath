package remind

import "errors"

// SMTPClient is the real mail client. Leave it as it is.
type SMTPClient struct{ Host string }

func (c *SMTPClient) Connect() error { return errors.New("no mail server here") }
func (c *SMTPClient) Quit() error    { return nil }
func (c *SMTPClient) Send(to, subject string) error {
	return c.Connect()
}

// Remind mails every address and returns how many mails were sent, and the first error.
func Remind(client *SMTPClient, addresses []string) (int, error) {
	sent := 0
	for _, to := range addresses {
		if err := client.Send(to, "Your interview is tomorrow"); err != nil {
			return sent, err
		}
		sent++
	}
	return sent, nil
}
