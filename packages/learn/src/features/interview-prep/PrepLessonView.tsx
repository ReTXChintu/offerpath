import { Alert, Button, Spinner as UiSpinner } from '@offerpath/ui';
import { useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { CodeBlock } from '../../components/CodeBlock';
import { useAssistant } from '../../components/OfferpathAssistant';
import {
  useMarkLesson,
  type PrepLesson,
  type PrepLessonContent,
  type PrepView,
} from '../../lib/interview-prep';

/**
 * One of a prep's own AI-written lessons, for a topic no Learn plugin
 * teaches; it sits inside the interview's Learn track (docs/learn.md
 * "Learn tracks"). Written when opened, then marked learned.
 */
export function PrepLessonView({
  prep,
  lesson,
  writing,
  writeError,
  onWrite,
  onNext,
  onPractise,
}: {
  prep: PrepView;
  lesson: PrepLesson;
  writing: boolean;
  writeError: unknown;
  onWrite: () => void;
  onNext: () => void;
  /** "Practise this topic": the workspace's Questions tab; else scroll to its section. */
  onPractise?: (lessonId: string) => void;
}) {
  const mark = useMarkLesson(prep.id);
  const assistant = useAssistant();
  const last = prep.lessons[prep.lessons.length - 1]?.id === lesson.id;

  return (
    <section className="prep-lesson mt4" aria-label={`Lesson: ${lesson.topic}`}>
      <div className="row items-center justify-between g3 wrap">
        <h3 className="t-h3" style={{ margin: 0 }}>
          {lesson.topic}
        </h3>
        <div className="row g2 wrap">
          {assistant && lesson.content ? (
            <Button
              size="sm"
              variant="ghost"
              icon="sparkles"
              onClick={() =>
                assistant.ask(
                  `I'm learning ${lesson.topic} for my interview. Explain it more simply, with another example.`,
                )
              }
            >
              Ask about it
            </Button>
          ) : null}
          {lesson.content ? (
            <Button
              size="sm"
              variant={lesson.learnedAt ? 'secondary' : 'primary'}
              icon={lesson.learnedAt ? 'check' : undefined}
              loading={mark.isPending}
              onClick={() => mark.mutate({ lessonId: lesson.id, learned: !lesson.learnedAt })}
            >
              {lesson.learnedAt ? 'Learned' : 'Mark as learned'}
            </Button>
          ) : null}
          {lesson.content ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                onPractise
                  ? onPractise(lesson.id)
                  : document
                      .getElementById(`practice-${lesson.id}`)
                      ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
              }
            >
              Practise this topic
              {(() => {
                const n = prep.questions.filter((q) => q.lessonId === lesson.id).length;
                return n > 0 ? ` (${n})` : '';
              })()}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={onNext}>
            {last ? 'Close' : 'Next lesson'}
          </Button>
        </div>
      </div>

      {lesson.content ? (
        <LessonContent content={lesson.content} />
      ) : lesson.status === 'WRITING' || writing ? (
        <div className="row items-center g3 mt3" role="status" aria-live="polite">
          <UiSpinner label="Writing" />
          <span className="t-small">Writing this lesson. It takes about a minute.</span>
        </div>
      ) : (
        <div className="col g3 mt3">
          {lesson.status === 'FAILED' || writeError ? (
            <Alert status="warning">
              {writeError
                ? describeError(writeError)
                : (lesson.error ?? 'It could not be written.')}
            </Alert>
          ) : (
            <p className="t-small" style={{ margin: 0 }}>
              It covers: {lesson.covers}
            </p>
          )}
          <div>
            <Button size="sm" variant="primary" onClick={onWrite}>
              {lesson.status === 'FAILED' ? 'Try again' : 'Write this lesson'}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function LessonContent({ content }: { content: PrepLessonContent }) {
  const [shown, setShown] = useState<Set<number>>(new Set());
  return (
    <div className="col g4 mt3">
      <div className="prep-lesson-grid">
        <Part title="What it is">{content.summary}</Part>
        <Part title="Why this job needs it">{content.whyItMatters}</Part>
      </div>
      <div>
        <h4 className="kv-label mb2">Key ideas</h4>
        <div className="prep-lesson-grid">
          {content.keyIdeas.map((idea) => (
            <Part key={idea.title} title={idea.title}>
              {idea.explanation}
            </Part>
          ))}
        </div>
      </div>
      <div>
        <h4 className="kv-label mb2">Example: {content.example.title}</h4>
        <p className="t-small" style={{ margin: 0 }}>
          {content.example.explanation}
        </p>
        {content.example.code ? (
          <div className="mt2">
            <CodeBlock code={content.example.code} language={content.example.language || null} />
          </div>
        ) : null}
      </div>
      <div className="prep-lesson-grid">
        <Part title="In the interview">{content.inTheInterview}</Part>
        <Part title="Your angle">{content.yourAngle}</Part>
      </div>
      <div className="prep-lesson-grid">
        <div>
          <h4 className="kv-label mb1">Pitfalls</h4>
          <ul className="bullets" aria-label="Pitfalls">
            {content.pitfalls.map((p) => (
              <li key={p} className="t-small">
                {p}
              </li>
            ))}
          </ul>
        </div>
        {content.learnMore.length > 0 ? (
          <div>
            <h4 className="kv-label mb1">Read more</h4>
            <ul className="bullets">
              {content.learnMore.map((r) => (
                <li key={r} className="t-small">
                  {r}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div>
        <h4 className="kv-label mb2">Check yourself</h4>
        <div className="col g2">
          {content.checkYourself.map((c, i) => (
            <div key={c.question} className="prep-fit-part">
              <div className="t-small" style={{ fontWeight: 600 }}>
                {c.question}
              </div>
              {shown.has(i) ? (
                <p className="t-small" style={{ margin: '6px 0 0' }}>
                  {c.answer}
                </p>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt1"
                  onClick={() => setShown((s) => new Set(s).add(i))}
                >
                  Show the answer
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Part({ title, children }: { title: string; children: string }) {
  return (
    <section aria-label={title} className="prep-fit-part">
      <h4 className="t-h4" style={{ fontSize: 13.5, margin: 0 }}>
        {title}
      </h4>
      <p className="t-small" style={{ margin: '6px 0 0' }}>
        {children}
      </p>
    </section>
  );
}

/**
 * Lessons grouped by area ("Languages", "Databases"...), in the order the
 * areas first appear; a list written before areas existed is one group.
 */
export function lessonAreas(lessons: PrepLesson[]): { name: string; lessons: PrepLesson[] }[] {
  const groups: { name: string; lessons: PrepLesson[] }[] = [];
  for (const lesson of lessons) {
    const name = lesson.area ?? '';
    let group = groups.find((g) => g.name === name);
    if (!group) {
      group = { name, lessons: [] };
      groups.push(group);
    }
    group.lessons.push(lesson);
  }
  return groups;
}
