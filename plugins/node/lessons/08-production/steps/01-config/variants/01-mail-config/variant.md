Write `loadMailConfig(env)` for the mail worker. It returns a **frozen** object:

| Field | From | Rule |
|---|---|---|
| `host` | `SMTP_HOST` | required, not empty |
| `port` | `SMTP_PORT` | a whole number from 1 to 65535; default `587` |
| `secure` | `SMTP_SECURE` | `true` only for the string `'true'`; default `false` |
| `from` | `MAIL_FROM` | required; must contain `@` |

If anything is wrong, throw **one** `Error` whose message starts with **`Invalid config:`** and names **every** bad variable.
