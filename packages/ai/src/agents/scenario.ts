/**
 * Scenario questions (user request, 2026-12-29): interviewers ask what you
 * would do, not only what a thing is. Every agent that writes technical
 * questions follows this one rule, so practice, preps and mocks agree.
 */
export const SCENARIO_RULE = `Scenario questions: at least half of the technical questions put the candidate in one concrete situation from real work and ask what they would do or what is going on: a symptom with a fact or number ("after yesterday's release this endpoint went from 80 ms to 4 s, but only for customers with many orders"), a production incident, a bug report, a changed requirement, a pull request to review, or a choice between two options under a real constraint. Give every fact needed to answer, keep it to one situation in two to four sentences, and end with a clear question. Never "what is X" dressed up with a company name. The situation is hypothetical ("your team runs...", "a customer reports..."): never claim it happened to the candidate.`;

/** For questions that come with key points: what a scenario's cover. */
export const SCENARIO_KEY_POINTS =
  "A scenario question's key points follow how a strong candidate would reason: what to check first and why, the likely cause, the fix, its trade-off, and how to stop it happening again. Use only the ones that apply.";
