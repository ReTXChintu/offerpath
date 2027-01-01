`Port(get)` reads a setting and turns it into a number. Its errors lose the cause.

- When `get` fails, return its error with `read port: ` in front.
- When the text is not a number, return the error of `strconv.Atoi` with `parse port: ` in front.
- In both cases `errors.Is` must still find the original error.
- `Optional(err)` is true when the error means that the setting is missing (`ErrMissing`), also when it is wrapped.
