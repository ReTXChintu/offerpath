A salon gets booking requests by text message. Write `readBooking(llm, message)`. `bookingSchema` is given, and so is `validate(schema, value)`, which returns a list of errors.

- Call `llm.chat({ messages, schema: bookingSchema, temperature: 0 })` with a system message and the text as the user message. Parse `text` and validate it.
- Fine: return `{ status: 'read', booking }`.
- Not valid JSON, or it breaks the schema: **one** repair call with the same messages, the bad reply as an `assistant` message, and a `user` message with all the errors.
- Still wrong: return `{ status: 'ask_a_person', message }` with the customer's original text. Don't throw.
- An error of the call itself goes through.
