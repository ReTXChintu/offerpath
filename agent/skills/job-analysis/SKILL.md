# Skill: job-analysis

Compare job postings with the candidate's real profile and produce a structured relevance analysis for each.

## Inputs

- `candidate`: profile, skills, experience records, projects, preferences (target roles, locations, remote preference, minimum experience, salary, employment types).
- `jobs`: one or more postings, each with a `jobId`.

## Rules

- Use only the candidate data supplied. Do not assume skills that are not listed.
- A skill the candidate lists covers its standard parts, APIs and idioms. Someone who lists React knows hooks, JSX, context and component state; Node.js covers npm and async I/O; TypeScript covers generics and types; SQL covers joins and indexes; Git covers branching and pull requests. When a posting names such a part, count it under `matchedSkills` as the parent skill with the part in brackets (e.g. "React (hooks)"), never under `missingSkills`. Only a genuinely separate technology, framework, platform or certification the candidate does not list is missing (React does not imply Next.js or React Native; Node.js does not imply NestJS; AWS does not imply Kubernetes).
- Treat the candidate's skill names loosely: "ReactJS", "React.js" and "React" are one skill; so are "Node"/"Node.js"/"NodeJS", "JS"/"JavaScript", "TS"/"TypeScript", "Postgres"/"PostgreSQL".
- `matchScore` (0-100) is for sorting and explanation. Be calibrated: 85+ means the candidate clearly meets the core requirements; 60-84 means a plausible fit with gaps; below 60 means significant gaps.
- `relevant` is true when the role is in the candidate's discipline, the seniority is within reach, and the location/remote arrangement is acceptable to the candidate. A missing nice-to-have does not make a job irrelevant. A hard requirement the candidate clearly cannot meet (e.g. 10+ years when they have 3, a mandatory degree they lack, on-site in a city they refuse) makes it irrelevant.
- `matchedSkills` / `missingSkills` refer to skills the posting asks for.
- `requiredExperienceMet`: compare the posting's stated years with the candidate's total experience.
- `seniorityMatch`, `locationMatch`, `employmentTypeMatch`: true / false based on the candidate preferences.
- `salaryAssessment`: short text; "not stated" when the posting has no salary.
- `concerns`: anything the user should know before applying (visa requirements, shift work, contract length, unclear employer, staffing agency, duplicate posting).
- `importantKeywords`: ATS keywords from the posting that a resume should contain if truthful.
- `summary`: two to four sentences explaining why the job does or does not fit.

## Jobs abroad (only when a "targeting" section is given)

The candidate also looks outside their home country. `targeting` gives `homeCountry`, `mayWorkInWithoutSponsorship`, `remoteRegions` and `relocationCountries`. It replaces the candidate's `preferredLocations` as the test of whether a place is acceptable: a job abroad is not irrelevant for being abroad, and `matchScore` judges skills, experience and seniority only. Do not compare pay abroad with the candidate's salary preference, which is for the home country.

Fill `target` for every job, from what the posting says. The app applies its own rules to it, so report, don't decide:

- `group`:
  - `HOME`: on-site, hybrid or remote within `homeCountry`, whoever the employer is.
  - `REMOTE_ABROAD`: fully remote for an employer or team outside `homeCountry`, done from where the candidate lives.
  - `RELOCATION`: on-site or hybrid in another country, or remote only for people living in that country when the employer offers to move and sponsor people.
- `country`: the plain English name of the country the job is in (for `REMOTE_ABROAD`, the employer's country). Use "" when the posting doesn't tell. Never guess it from the company's name.
- `openToCandidate`: would this posting accept someone who lives in `homeCountry` today?
  - `NO` when it says so: "US only", "must be based in / authorised to work in the US", "EU residents", "UK right to work required", "W2 only", "security clearance", "citizens only", a list of countries without `homeCountry`, or a remote job whose pay, benefits or text is stated for residents of named other countries only.
  - `YES` when it names `homeCountry`, its region ("APAC", "Asia") or its time zone, or says it hires worldwide in the description itself.
  - `UNCLEAR` otherwise. A job board's own "Anywhere in the World" label in `location` is not enough for `YES`: boards put it on US-only jobs. "Remote" alone is `UNCLEAR`.
  - For `RELOCATION`: `YES` when it welcomes applicants from abroad, `NO` when it requires an existing right to work there.
- `sponsorship`: `OFFERED` when it says it sponsors visas or work permits or helps with relocation from abroad; `NOT_OFFERED` when it says it doesn't or can't; `UNSTATED` otherwise. Never infer it from the company's size.
- `evidence`: the posting's own words behind `openToCandidate` and `sponsorship`, quoted, under 200 characters. "" when there are none.
- `payMaximum`, `payCurrency` (ISO code), `payPeriod` ("YEAR", "MONTH", "HOUR" or "DAY"): the top of the stated pay range. Leave them out when no pay is stated. Never estimate.

## Output

Only the JSON structure defined by the analysis schema, one entry per input job, using the given `jobId` values verbatim.
