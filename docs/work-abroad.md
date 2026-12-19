# Looking for work abroad

Settings → **Where to work**. Off by default; off, hunts behave as before. The rules are in `crates/offerpath-core/src/targeting.rs`, and Claude only reports what a posting says (`target` in `agent/schemas/analysis.json`).

## Groups

| Group           | What                                                 | Default share |
| --------------- | ---------------------------------------------------- | ------------- |
| `REMOTE_ABROAD` | Remote for a company abroad, worked from home        | 40%           |
| `RELOCATION`    | On-site or hybrid abroad, needs a sponsored visa     | 35%           |
| `HOME`          | The profile's preferred locations, as it always was  | 25%           |

The shares split each site's job quota and order the prepared applications, so the per-run and daily limits cut every group alike. A group with too few jobs leaves its places to the others. Big sites get one Claude run per group: asked for all groups at once, Claude stopped after the local results.

## Verdicts

| Verdict  | When                                                                                                                                           | Effect                             |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `GO`     | At home; remote and says it accepts the home country; sponsorship offered                                                                      | Prepared; may be auto-applied      |
| `REVIEW` | The posting doesn't say                                                                                                                        | Prepared; always waits for the user |
| `HOLD`   | Sponsorship not mentioned and the employer isn't on the country's public list; or the group is off                                             | Stays in Jobs                      |
| `DROP`   | Closed to the home country, no sponsorship, a country not on the list, or pay below the visa minimum                                           | Not relevant                       |

The visa minimums are defaults for 2026/2027 (`DEFAULT_RELOCATION`) and change every January or July. Users can edit them; update the defaults with a release. Two depend on age: the UK default (£38,290, 70% of the £54,700 developer rate) is for people under 26, the Dutch one (€4,523 a month) for people under 30.

## Sponsor lists

`sponsors.rs` downloads the UK register of licensed sponsors and the Dutch register of recognised sponsors whole, keeps them a week in `<data dir>/sponsors`, and looks names up locally. Company names are never sent anywhere. Other countries have no list here: their verdict is `REVIEW` unless the posting offers sponsorship.

## Answers

Saved answers about visas, work permits, sponsorship and pay (`is_country_dependent`) are used only in the country they are true in. Abroad, the app derives the work-permit answers from "countries you may work in", and the expected pay from the settings (empty: the run stops and asks). Answers given for a job abroad are saved under the category `abroad:<country>`. A job whose country isn't known gets none of them.

## Sites

`KNOWN_SOURCES` is the search order. We Work Remotely is read from its public RSS feeds (`wwr.rs`), without browser or Claude; its "Anywhere in the World" label is often wrong, so the analysis judges the text. Y Combinator and Welcome to the Jungle need the user signed in to them in Chrome.

With `applyOnCompanySite` (on by default) an apply run looks for the same job on the employer's own site first, and falls back to the job site (`agent/skills/chrome-application/SKILL.md`).

## Trying it for real

```bash
cargo test -p offerpath-core --lib -- --ignored real_feeds real_lists
cargo test -p offerpath-core --test real_claude_smoke -- --ignored --nocapture real_claude_reads_who
OFFERPATH_REAL_CHROME=1 OFFERPATH_SMOKE_SOURCE=Wellfound \
  cargo test -p offerpath-core --test real_claude_smoke -- --ignored --nocapture real_search
```

They use an invented candidate and never apply to anything.
