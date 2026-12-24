import { Field, Panel, Select } from '@offerpath/ui';

import { describeError } from '../../components/AiOffline';

import { useLearnAi, useSetLearnAiCap } from './ai';

const CAPS = [0, 10, 20, 40, 60, 100, 200];

/**
 * Settings → AI: at most this many Learn help calls a day on the OpenAI key
 * (plan section 5). Desktop Claude is not counted.
 */
export function LearnAiCapSettings() {
  const ai = useLearnAi();
  const setCap = useSetLearnAiCap();
  const view = ai.data;
  if (!view || typeof view.cap !== 'number') return null;
  const options = CAPS.includes(view.cap) ? CAPS : [...CAPS, view.cap].sort((a, b) => a - b);
  return (
    <Panel title="Learn on your OpenAI key">
      <div className="t-small mb4">
        When your laptop is away, Learn&apos;s lesson help (Explain the red check, hints, Ask about
        this lesson, reviews and explain-backs) uses your OpenAI key, up to a daily limit. Claude on
        your laptop is never counted. Used today: {view.usedToday} of {view.cap}.
      </div>
      <Field
        label="Daily limit"
        hint="Lesson help calls a day on the OpenAI key. 0 turns it off."
        error={setCap.error ? describeError(setCap.error) : undefined}
      >
        <Select
          aria-label="Daily limit for Learn on the OpenAI key"
          value={String(view.cap)}
          onChange={(e) => setCap.mutate(Number(e.target.value))}
          disabled={setCap.isPending}
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? 'Off' : `${n} a day`}
            </option>
          ))}
        </Select>
      </Field>
    </Panel>
  );
}
