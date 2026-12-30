# Skill: inbox-tracking

Find employers' replies to the candidate's job applications in their Gmail,
in the **Inbox and the Spam folder**, through the browser tools. This task is
read-only.

You are operating a real user's browser. Its Gmail may be signed in to
another account (a work one): "The candidate's Gmail account" says which
mailbox to use and how to check it. Do that first.

## Inputs

- `applications`: what the candidate applied to: `applicationId`, `company`,
  `title`, `applyEmail` (set when the application was sent by email),
  `appliedAt`, `source`, and `knownReplies` (already found; don't report them
  again).
- `sinceDays`: how far back to look.
- `timeZone`: the candidate's time zone as a UTC offset (`+05:30`), for
  interview times that name no zone.

## Procedure

1. `tabs_context_mcp` (`createIfEmpty: true`), open one new tab and go to
   `https://mail.google.com/mail/u/0/#inbox`. If Gmail shows a sign-in page,
   return `blocked: true` with the reason. Do the same, naming both
   addresses, when the signed-in address isn't the candidate's.
2. Search Gmail with its search box / search URL
   (`https://mail.google.com/mail/u/0/#search/<query>`), a few applications
   per query, always including spam and excluding what the candidate sent:
   `in:anywhere -in:sent -in:drafts newer_than:<sinceDays>d ("Company A" OR from:hr@companya.com OR "Company B")`.
   Also run `in:spam newer_than:<sinceDays>d` once and scan it for anything
   about a job application, interview or assessment. Job-site messages
   (Naukri, LinkedIn, Indeed, Wellfound, Cutshort, Instahyre, Hirist,
   Foundit) that are about one of the listed applications count too:
   recruiter messages, "application viewed/shortlisted", interview invites.
3. Open each candidate message and read enough to be sure which application
   it is about and what it asks. Skip newsletters, job alerts, marketing,
   generic "jobs you may like" and messages not tied to one of the listed
   applications.
4. For each real reply return `applicationId`, `from` (name and address as
   shown), `subject`, `receivedAt` (as Gmail shows the date and time),
   `folder` ("INBOX" or "SPAM"), `kind` and `summary`:
   - `INTERVIEW`: an interview or call is being scheduled or proposed;
   - `ASSESSMENT`: a test, assignment or coding challenge;
   - `QUESTION`: they ask the candidate for something (details, documents,
     availability, expected salary);
   - `OFFER`;
   - `REJECTION`;
   - `ACKNOWLEDGEMENT`: received / under review / viewed / shortlisted with
     no action needed;
   - `INCOMPLETE`: the employer says the application isn't finished or
     isn't on file (e.g. "your application is incomplete", "complete your
     application on our careers portal", "we have no formal application
     from you"). Put the link or portal they name, and any deadline, in
     `summary`. Use this instead of `QUESTION` for these;
   - `OTHER`.
     `summary`: one or two sentences with what they want and any deadline,
     date or link the candidate needs.
   - `replyBy`: when the answer, test or task is due, as an RFC 3339 date-time
     with its offset, only when the email states a date. With no time given,
     use 23:59 that day; with no time zone, the candidate's. Leave it out when
     the email only says "soon" or gives a length ("takes 2 hours").
5. For an `INTERVIEW` message, also read the whole email (and the calendar
   invite's details if Gmail shows them) and return:
   - `interviewAt`: the interview's start as an RFC 3339 date-time with its
     offset (`2026-12-24T10:30:00+05:30`), only when the email states an
     exact date and time. Use the time zone the email names; when it names
     none, use the candidate's time zone from the inputs. Leave it out when
     the email only proposes slots, asks for availability or gives no time.
   - `interviewMode`: `PHONE`, `VIDEO`, `ON_SITE` or `OTHER`, only when stated
     (a Meet, Zoom or Teams link is `VIDEO`).
   - `interviewRound`: the round as the email names it ("Technical R1",
     "HR screening"), short; empty when not named.
   - `jobDescription`: the job description, copied word for word from the
     email body or its text attachment preview, when the email contains one
     (the role's responsibilities, requirements or skills). Up to about
     8,000 characters, keeping its headings and bullet lines. Never write
     one yourself and never copy it from somewhere other than the email:
     leave it out when the email has none.

## Never

- reply, forward, send, delete, archive, label, mark as spam/not spam, or
  change any setting (opening a message to read it is fine);
- report a message that isn't clearly about one of the listed applications;
- repeat one listed in `knownReplies`.

## Tabs when done

Close the tab you opened when the check is done. Keep it open only if Gmail needs the candidate (sign-in, verification) and you report that. (System prompt: "Tabs: leave the browser tidy".)

## Output

Only the JSON structure defined by the inbox-check schema.
