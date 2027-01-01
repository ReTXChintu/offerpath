`SalaryRange` is used with **two** models: `<SalaryRange v-model:from="low" v-model:to="high" />`, both numbers.

- Each of the two number inputs (`.from` and `.to`) shows its model and changes it. An emptied field changes nothing.
- `from` is never above `to`: if the user raises `from` above `to`, `to` goes up with it, and if `to` is lowered below `from`, `from` goes down with it.
- `<p>` shows **12 to 18 lakh**.
