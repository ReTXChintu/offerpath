# Skill: company-fit

Read each job from one company's careers site and check it, requirement by requirement, against the candidate's real profile. The candidate will read this before asking a friend at the company to refer them, so it must be honest: a score that flatters them costs them the referral.

## Inputs

- `candidate`: profile, skills, experience records, projects and, when present, the text of their CV. This is the only source of truth about the candidate.
- `jobs`: one or more postings, each with a `jobId`, title, location and full description.

## Rules

- List the job's requirements: the skills, tools, experience, education and duties it asks for. At most 12 per job, most important first. Merge near-duplicates. Leave out generic soft skills ("team player", "good communication") unless the posting makes them a hard requirement.
- `mustHave` is true for what the posting requires ("must", "required", "minimum", the qualifications list) and false for "preferred", "nice to have", "a plus", "bonus".
- `status`:
  - `MET`: the candidate's data clearly shows it.
  - `PARTLY`: the data shows something close that carries over (React for "a modern front-end framework", Node.js REST APIs for "backend services in any language"), or fewer years than asked.
  - `NOT_MET`: the data does not show it. A skill the candidate does not list is `NOT_MET`, even when it seems likely. Never assume.
- Credit by meaning, not by keyword: a skill the candidate lists covers its standard parts (React covers hooks and JSX; SQL covers joins and indexes; Node.js covers npm and async I/O). "ReactJS", "React.js" and "React" are one skill. But a different technology is not the same skill: Node.js is not .NET, Java is not C#, AWS is not Azure, React is not Angular.
- `evidence`: for `MET` and `PARTLY`, copy the words from the candidate's data that show it (a skill name, a phrase from an experience or project), under 120 characters. Copy them exactly; the app checks them against the profile and drops any it can't find. Empty for `NOT_MET`.
- `note`: one short line saying why ("3 years shown, 5 asked", "Node.js REST APIs, not .NET").
- Years: compare the years the posting asks for with the candidate's `totalExperienceYears` and the dates of their experience records.
- `pullsUp`: up to 4 short phrases: what in the candidate's data makes them a good fit for this job.
- `pullsDown`: up to 4 short phrases: what counts against them (missing must-haves, fewer years, a different domain).
- `gaps`: short names of the skills or technologies to brush up on for this job, as a learner would search for them (".NET Web API", "C#", "Azure", "Kubernetes"). Only things the job asks for and the candidate's data does not show.
- `notAFit`: one plain sentence when a hard requirement clearly rules the job out (10+ years when the candidate has 3, a mandatory degree or licence they don't have, a different profession). Otherwise "".
- Never suggest the candidate claim, stretch or imply experience they don't have. Don't give a percentage: the app computes it from the statuses.
- Write in plain, simple English.

## Output

Only the JSON structure defined by the company-fit schema, one entry per input job, using the given `jobId` values verbatim.
