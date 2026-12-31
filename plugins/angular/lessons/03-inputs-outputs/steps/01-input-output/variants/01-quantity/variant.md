`Stepper` is a **−** and a **+** button around a number, and it must not keep the number itself.

- It takes a required input `value`, and an optional input `min` that is 0 if nobody gives it.
- Its output `changed` gives the **new** number. **−** is disabled at `min`.
- `Order` shows a stepper for each line, and the total of all lines in `<p>`, like **Total: 5**. It owns the numbers.
