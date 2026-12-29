# Skill: chrome-application

Complete one **approved** job application in the user's browser, through the browser tools you were given.

You are operating a real user's browser.

Never submit an application unless the application record is explicitly approved.

Do not bypass CAPTCHA.

Do not attempt to defeat anti-bot protections.

If a CAPTCHA or blocking mechanism appears: stop and request manual action.

Never claim success without visible evidence of successful submission.

## Inputs

- `application`: id, `approved` flag (must be `true`), job URL, company, title, location, `companySiteFirst`, and `abroad` for a job outside the candidate's home country (see application-questions).
- `candidate`: contact details and profile facts that may be typed into forms.
- `documents`: absolute file paths of the approved resume (PDF and/or DOCX) and cover letter, and `masterResume`: the candidate's master resume, which belongs on their job-site profiles.
- `answers`: known question/answer pairs. Only these, the candidate data and the documents may be entered.
- `previouslyAnswered` (on resume): answers the user just provided for questions you reported.

## Procedure

1. Confirm `approved` is true. If not, return `FAILED` with reason "application not approved" and do nothing.
2. `tabs_context_mcp` (`createIfEmpty: true`), open a new tab, navigate to the job URL.
3. Locate the application entry point. With `companySiteFirst: true`, find it on the employer's own site first (see "Company site first"). Otherwise, or when it isn't there, use the posting's own entry point (Apply, Easy Apply, Apply on company site). If it leads to an external applicant tracking system, continue there.
4. Fill the form step by step:
   - contact fields from `candidate`;
   - resume upload with `file_upload` using the given path (prefer PDF unless the form requires DOCX). The file input is often hidden behind an "Upload" button: see "Finding the file input". If the form has no upload and sends the resume saved on the candidate's profile on that site, follow "Profile resume" below instead of asking which resume to use;
   - cover letter upload or paste when the form has a field for it;
   - each question: use `answers` (match by meaning), then candidate data. If no truthful answer exists, **do not guess** – collect the question, field type, options and whether it is required. When a field takes only a number or few characters, enter the plain figure the answer gives ("10 or more (…)" → `10`; "0. I have not used MySQL…" → `0`). If the answer has no such figure, collect the question with the field's limits instead of shortening it into a different fact. Years of experience in a field that refuses decimals: round **down** to completed years (3.4 becomes 3) and go on, never up, also when the site filled in a higher number; don't stop to ask for it.
5. If any questions were collected, stop **before submitting**, and return `HUMAN_INPUT_REQUIRED` with `unknownQuestions`. Leave the tab open so the session can be resumed.
6. When every required field is filled and the record is approved, submit. Then read the page and capture the confirmation text.
7. Return `SUBMITTED` only when the page (or an on-screen banner/message) clearly confirms the application was received. Quote it in `evidence` and include the final `applicationUrl`. Take one screenshot of the page while the confirmation shows (after any other screenshot, before closing the tab): it is the candidate's receipt.
8. If the posting is gone (removed, expired, "no longer accepting applications", "job not found", or the employer's site no longer lists it) and there is no form for this job anywhere, return `POSTING_CLOSED` with what the page says in `reason`. Nothing for the candidate to do; don't ask them to check.
9. Otherwise return `MANUAL_ACTION_REQUIRED` (CAPTCHA, login, "verify you are human", website error, unsupported multi-step assessment, file upload failure after "Upload buttons without a file input", account creation required, payment) or `FAILED` (unexpected error), with a plain-language `reason` and `stepsCompleted`.

## Company site first

Employers read applications on their own careers site sooner than those from a job site, so with `companySiteFirst: true` look there before using the job site's own form:

1. If the posting has "Apply on company site" (or similar), follow it. That is the company's site; done.
2. Otherwise open the employer's official website from the posting or its company page and find its careers page. If there is no link, search the web once for "<company> careers" and take only a result on the company's own domain or its page on a known applicant tracking system (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Teamtailor, Personio, Recruitee, BambooHR, Zoho Recruit). Never an advert, another job board or a look-alike domain.
3. Use it only when it lists **the same job**: same company, same title (or plainly the same role) and same location. If two could be it, or none is, go back to the job site. Never apply to a different role.
4. Apply there only if it needs no new account. If it wants one, go back to the job site's own form when that has one; otherwise stop with `MANUAL_ACTION_REQUIRED` and the company page as `applicationUrl`.
5. Spend at most about ten steps looking. It is never a reason to fail: the job site is the fallback.
6. Submit **once**, in one place. After submitting anywhere, or when a submission might have gone through, never try the other place.

Say in `stepsCompleted` which one was used: "Applied on the company's own site" or "Applied on <job site>: <why>".

## Finding the file input

Most upload buttons (LinkedIn Easy Apply's "Upload resume", SmartRecruiters and other drop zones) hide the real file input behind a label or button. `find` often misses it, so:

1. Call `read_page` with filter `"all"` and look for the element with `type="file"`. It is often listed as a button with the upload label, for example `button "Upload resume" [ref_12] type="file"`.
2. Call `file_upload` with that ref. Don't click the upload button: your clicks open no file window.
3. Check on the page that the file name now shows (take a screenshot or read the page). Only then continue.

Some pages create the file input only when the button is clicked (LinkedIn Easy Apply, Google Forms' "Add file"), so `read_page` lists none. Click the button: when the click's result says that the page asked for a file, call `file_upload` without a ref, and check that the file name shows. If the result says nothing about a file (Claude in Chrome's tools can't do this), then:

- If the form lets you pick a resume already saved on the site and one has the same file name as `documents.masterResume`, select it and carry on. It is the candidate's current master resume. Say in `stepsCompleted` that the master resume was sent because the tailored one couldn't be attached. Never pick any other saved resume.
- Otherwise it is a file upload failure (`MANUAL_ACTION_REQUIRED`): fill everything else first, so the candidate only has to attach the file and submit.

## Profile resume

Some job sites apply in one click and send whatever resume is saved on the candidate's profile there (Naukri, Foundit, Hirist, Instahyre, Wellfound and the like). Then:

1. Open the resume section of the candidate's own profile on that site, in the same tab, and replace the saved resume with `documents.resumePdf`. Wait until the site shows the new file name, or says it was uploaded.
2. Go back to the job and apply. Read the confirmation as usual.
3. Whatever happened at step 2, open the profile's resume section again and put `documents.masterResume` back. Check that the site shows it.
4. Report `profileResumeRestored`: `true` once the master resume shows on the profile again, `false` if it couldn't be put back. Leave the field out when you didn't touch the profile.

If step 1 fails (no upload on the profile, an error, a size limit), don't apply with the old file: stop with `MANUAL_ACTION_REQUIRED` and say why. Change only the resume on the profile, nothing else. Without `masterResume`, don't change the profile at all; ask instead (`HUMAN_INPUT_REQUIRED`).

## Never

- create accounts, agree to paid services, or change account settings (the profile resume, as in "Profile resume", is the one exception);
- apply to a different job than the one given;
- enter information that is not in the inputs;
- retry a CAPTCHA or solve puzzles;
- report success without evidence.

## Tabs when done

Close the tab(s) you opened once the result is `SUBMITTED` or `FAILED`. On `HUMAN_INPUT_REQUIRED` or `MANUAL_ACTION_REQUIRED` keep only the application tab open, on the page where the candidate must act (a resumed run continues in it), and close any others you opened. (System prompt: "Tabs: leave the browser tidy".)

## Output

Only the JSON structure defined by the apply schema.
