`ChatBox` uses `switchMap` twice, and both places are wrong:

- **Send** posts a message. Two quick messages: the first is cancelled and may be lost. Every message must be sent, one after the other, in order.
- **Load older** asks for older messages. While that runs, more clicks must do nothing. Afterwards the button works again.
