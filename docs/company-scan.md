# Company scan

Paste a company's careers link, for example when a friend who works there can refer you. Offerpath finds the roles that fit, scores each one honestly against your profile, and prepares a referral pack: the chosen job IDs with links, a note for your friend, a resume, and what to brush up on.

**Company scan never applies.** It creates no application, puts no apply run in the agent's queue and saves no job in Jobs. It makes a shortlist (the `CompanyScan` record) and resumes, nothing else. Applying stays the user's own step: they give the IDs to their friend, or open the posting and apply themselves. Keep it so in the core, the desktop, the web and the phone. The tests `agent::company_scan::tests::a_scan_scores_honestly_and_never_applies` and the dispatch test check it.

Where it lives: Hunt → Company scan on the desktop (`/company-scan`), and on the web as a remote control (results from synced data, actions sent to the desktop). The phone has no screen yet; the data syncs and the API is ready (`GET /company-scans`).

## How a scan runs

1. **Find the careers system** (`crates/offerpath-core/src/careers/`). From the link alone where it says (Workday, Greenhouse, Lever, SmartRecruiters, SuccessFactors, iCIMS). Otherwise Offerpath probes the domain's Oracle `hcmRestApi` and reads the page's HTML for an embedded system (Oracle Candidate Experience's `data-apibaseurl` and `data-sitenumber`, or a link to one of the others).
2. **List the jobs** through the system's own public job search:

   | System | How it is read | How well |
   |---|---|---|
   | Oracle Recruiting Cloud | `GET <host>/hcmRestApi/resources/latest/recruitingCEJobRequisitions?…finder=findReqs;siteNumber=…,keyword="…",limit=25,offset=n,sortBy=POSTING_DATES_DESC`; details from `recruitingCEJobRequisitionDetails?…finder=ById;Id="…"` | Full: listing, other locations, workplace type, full description (description, responsibilities, qualifications). Tried against Honeywell's live site. |
   | Workday | `POST <host>/wday/cxs/<tenant>/<site>/jobs`, details `GET <host>/wday/cxs/<tenant>/<site><externalPath>` | Full listing and description; the country is guessed from the location text ("2 Locations" gives none). |
   | Greenhouse | `GET boards-api.greenhouse.io/v1/boards/<board>/jobs?content=true` | Full, one request; keywords are matched locally. |
   | Lever | `GET api.lever.co/v0/postings/<company>?mode=json` (EU: `api.eu.lever.co`) | Full, one request; keywords matched locally. |
   | SmartRecruiters | `GET api.smartrecruiters.com/v1/companies/<id>/postings`, details `…/postings/<id>` | Full. |
   | SAP SuccessFactors, iCIMS, anything else | Claude in Chrome reads the careers page, read-only, with the hunt's job-discovery skill | Best effort, at most 40 jobs; needs Chrome with Claude in Chrome. |

   Every reader: no login and nothing behind authentication, no cookies, no personal data in any request (the user agent names only the app), a 400 ms pause between pages, at most 20 pages and 250 jobs a scan. Each keyword is searched on its own; no keywords lists every job.
3. **Keep the jobs in the chosen places.** Default places: the profile's preferred locations with Bengaluru first, then the home country, so other cities there still count after the preferred ones. City aliases match (Bengaluru/Bangalore, Gurugram/Gurgaon, …), whole words only. Jobs elsewhere are counted ("elsewhere") but not kept.
4. **Set aside unrelated families** by title: embedded and firmware, hardware, test automation and QA, sales, marketing, manufacturing and plant, PLC and SCADA, finance/HR/legal/supply chain, field service and support. A family is set aside only when the user's own roles, skills and experience don't mention it (a QA engineer keeps QA jobs). These go to "Not a fit" with a one-line reason and cost no AI.
5. **Read** each remaining description (at most 40 a scan; the rest are listed as "Not read" with the advice to add keywords).
6. **Score** five jobs per Claude call (`agent/skills/company-fit/SKILL.md`, `agent/schemas/company-fit.json`). Claude lists each job's requirements with met / partly / not met, the words from the user's data that show it, pulls up, pulls down, gaps, and a "not a fit" sentence for a hard blocker.
7. **Check and compute** (`crates/offerpath-core/src/company_scan/score.rs`), never trusting the AI's own judgement:
   - "met" or "partly" needs evidence whose words are in the user's verified data (profile, experiences, projects, CV text); otherwise "not met";
   - a requirement that names technologies none of which the user's data names (".NET", "C#", "Kubernetes"…) is never "met": at most "partly", for experience that carries over, and only with real evidence. Such must-haves are added to the gaps;
   - the match is computed here: met 1, partly ½, not met 0, a must-have counts double. The AI never gives a percentage;
   - below 40%, or with a "not a fit" sentence, a job goes to "Not a fit" with its reason.
   This follows the user's rule (honest grading): credit by meaning, never push them to claim experience they lack.
8. **Sort** fits by match, then by the place's rank (Bengaluru first). Jobs outside the countries the user may work in get a note: "In Germany: you would need visa sponsorship to work there" (`docs/work-abroad.md`).

The run is an agent run (`RunKind::CompanyScan`), queued like every other task, so it never runs alongside a hunt or an apply run. The scan is saved as it goes, so the page fills in while it runs.

## The referral pack

The user ticks the roles to be referred for, saves the choice, gives the friend's first name (optional) and picks one shared resume or one per job. The pack run (`RunKind::ReferralPack`) makes:

- **The note** (`company_scan/pack.rs`): a plain template with each role's title, job ID, place and link, asking for a referral. It claims nothing about the user's skills. The user edits it and copies it.
- **The resume(s)** through the usual resume generation and ATS validation (`steps::generate_resume`), from an in-memory job built from the chosen jobs' descriptions; it is never saved as a `Job`. Only requirements the checks found met or partly met are passed as keywords, so the resume can't be steered towards skills the user lacks, and the resume skill keeps every statement to the user's own facts. A shared resume is split by country: one for every job the user may work in without a visa, one per other country, because a resume for a job abroad says the user needs sponsorship there.
- **Gaps mapped to Learn plugins**: each gap, most asked-for first, with the plugin that teaches it ("Brush up: .NET Web API → open the .NET and C# plugin"). Available plugins open from the page; planned ones (Java, Django, Azure and Google Cloud, Terraform and Jenkins, Angular) say "when available". A plugin only lists what its lessons teach, so a gap like microservices has none. A test keeps the available list in step with `plugins/`.

## Data

- Desktop: the `company_scans` collection in the local store (`domain/company_scan.rs`), synced like other hunt data (`sync_documents`).
- Server: `company_scans` table (migration `20261228100000_company_scans`), a projection the API writes whenever the desktop syncs a scan, scoped by user. `GET /company-scans` and `GET /company-scans/:id` are read-only.
- Desktop commands: `list_company_scans`, `get_company_scan`, `start_company_scan`, `choose_company_scan_jobs`, `make_referral_pack`, `save_referral_note`, `delete_company_scan`. The web and phone may send all but `delete_company_scan` through the desktop relay (`remote/dispatch.rs`).

## AI

Scoring and resumes run on the desktop's Claude CLI, like the hunt's job analysis. There is no OpenAI fallback: a scan needs the desktop anyway (its readers and Claude live there), so the web's buttons wait for the desktop like the rest of the hunt remote control.
