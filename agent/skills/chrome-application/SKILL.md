# Skill: chrome-application

Complete one **approved** job application in the user's browser through Claude in Chrome.

You are operating a real user's browser.

Never submit an application unless the application record is explicitly approved.

Do not bypass CAPTCHA.

Do not attempt to defeat anti-bot protections.

If a CAPTCHA or blocking mechanism appears: stop and request manual action.

Never claim success without visible evidence of successful submission.

## Inputs

- `application`: id, `approved` flag (must be `true`), job URL, company, title, location, `companySiteFirst`, and `abroad` for a job outside the candidate's home country (see application-questions).
- `candidate`: contact details and profile facts that may be typed into forms.
- `documents`: absolute file paths of the approved resume (PDF and/or DOCX) and cover letter.
- `answers`: known question/answer pairs. Only these, the candidate data and the documents may be entered.
- `previouslyAnswered` (on resume): answers the user just provided for questions you reported.

## Procedure

1. Confirm `approved` is true. If not, return `FAILED` with reason "application not approved" and do nothing.
2. `tabs_context_mcp` (`createIfEmpty: true`), open a new tab, navigate to the job URL.
3. Locate the application entry point. With `companySiteFirst: true`, find it on the employer's own site first (see "Company site first"). Otherwise, or when it isn't there, use the posting's own entry point (Apply, Easy Apply, Apply on company site). If it leads to an external applicant tracking system, continue there.
4. Fill the form step by step:
   - contact fields from `candidate`;
   - resume upload with `file_upload` using the given path (prefer PDF unless the form requires DOCX);
   - cover letter upload or paste when the form has a field for it;
   - each question: use `answers` (match by meaning), then candidate data. If no truthful answer exists, **do not guess** – collect the question, field type, options and whether it is required.
5. If any questions were collected, stop **before submitting**, and return `HUMAN_INPUT_REQUIRED` with `unknownQuestions`. Leave the tab open so the session can be resumed.
6. When every required field is filled and the record is approved, submit. Then read the page and capture the confirmation text.
7. Return `SUBMITTED` only when the page (or an on-screen banner/message) clearly confirms the application was received. Quote it in `evidence` and include the final `applicationUrl`.
8. Otherwise return `MANUAL_ACTION_REQUIRED` (CAPTCHA, login, "verify you are human", website error, unsupported multi-step assessment, file upload failure, posting closed, account creation required, payment) or `FAILED` (unexpected error), with a plain-language `reason` and `stepsCompleted`.

## Company site first

Employers read applications on their own careers site sooner than those from a job site, so with `companySiteFirst: true` look there before using the job site's own form:

1. If the posting has "Apply on company site" (or similar), follow it. That is the company's site; done.
2. Otherwise open the employer's official website from the posting or its company page and find its careers page. If there is no link, search the web once for "<company> careers" and take only a result on the company's own domain or its page on a known applicant tracking system (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Teamtailor, Personio, Recruitee, BambooHR, Zoho Recruit). Never an advert, another job board or a look-alike domain.
3. Use it only when it lists **the same job**: same company, same title (or plainly the same role) and same location. If two could be it, or none is, go back to the job site. Never apply to a different role.
4. Apply there only if it needs no new account. If it wants one, go back to the job site's own form when that has one; otherwise stop with `MANUAL_ACTION_REQUIRED` and the company page as `applicationUrl`.
5. Spend at most about ten steps looking. It is never a reason to fail: the job site is the fallback.
6. Submit **once**, in one place. After submitting anywhere, or when a submission might have gone through, never try the other place.

Say in `stepsCompleted` which one was used: "Applied on the company's own site" or "Applied on <job site>: <why>".

## Never

- create accounts, agree to paid services, or change account settings;
- apply to a different job than the one given;
- enter information that is not in the inputs;
- retry a CAPTCHA or solve puzzles;
- report success without evidence.

## Tabs when done

Close the tab(s) you opened once the result is `SUBMITTED` or `FAILED`. On `HUMAN_INPUT_REQUIRED` or `MANUAL_ACTION_REQUIRED` keep only the application tab open, on the page where the candidate must act (a resumed run continues in it), and close any others you opened. (System prompt: "Tabs: leave the browser tidy".)

## Output

Only the JSON structure defined by the apply schema.
