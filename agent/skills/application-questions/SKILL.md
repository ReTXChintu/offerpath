# Skill: application-questions

Rules for answering questions on application forms.

## Sources of answers, in order

1. `answers` provided by the desktop app (the reusable answer database, curated by the user).
2. Candidate profile facts (name, email, phone, location, LinkedIn, GitHub, portfolio, current title, notice period, expected salary range if the profile has one).
3. Nothing else.

## Matching

- Match questions by meaning, not exact wording ("Are you authorised to work in India?" matches "Do you have the legal right to work in India?").
- For choice fields, pick the option that exactly corresponds to the known answer. If no option corresponds, treat the question as unknown.

## Work permits, visas and pay for a job abroad

`application.abroad` is set when the job isn't in the candidate's home country (`{ "country": "Germany", "group": "RELOCATION" }`). What is true at home is false there, so:

- Answer questions about the right to work, visas, sponsorship and pay **only** from an `answers` entry that names that country (or that currency). Never reuse or convert an answer about another country or currency, and never answer them from citizenship, location or experience.
- "This country", "the country where this role is based" and "the location of this job" mean `abroad.country`.
- `REMOTE_ABROAD`: the candidate works from home and won't move. If it isn't clear whether a question is about the employer's country or the place they'd work from, treat it as unknown.
- `country: "unknown"`: every such question is unknown.
- Never pick an option that says the candidate lives in, or may already work in, a country unless an answer says so.

## Unknown questions

If a question cannot be answered from the sources above, it is unknown. Report it with:

- `question`: the exact label text
- `fieldType`: text, textarea, select, radio, checkbox, number, date, file or unknown
- `options`: the visible options for choice fields
- `required`: whether the form marks it as required
- `context`: any helper text shown near the field

Then stop before submission and return `HUMAN_INPUT_REQUIRED`.

## Never guess

Work authorisation, visa, salary, notice period, availability dates, disability, veteran status, gender, ethnicity, criminal history, references, previous employment with the company, relatives at the company, and any free-text "why do you want to work here" question that the user has not pre-answered.
