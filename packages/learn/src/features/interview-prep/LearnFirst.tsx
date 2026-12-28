import { matchSkill } from '@offerpath/playgrounds';
import { catalogue } from '@offerpath/plugins';
import { Alert, Badge, Button, Panel, ProgressBar, Spinner as UiSpinner } from '@offerpath/ui';
import { useEffect, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { CodeBlock } from '../../components/CodeBlock';
import { useAssistant } from '../../components/OfferpathAssistant';
import { learnPaths, useLearnNavigate } from '../../context';
import {
  lessonsPending,
  useMarkLesson,
  useReadInDepth,
  useRewriteLessons,
  useWriteLesson,
  type PrepLesson,
  type PrepLessonContent,
  type PrepView,
} from '../../lib/interview-prep';

/**
 * "Learn first": every skill the job names, taught before the practice
 * questions, in learning order. The list comes with the prep; a lesson is
 * written when it is opened, then marked learned.
 */
export function LearnFirst({
  prep,
  initialOpenId = null,
  onPractise,
}: {
  prep: PrepView;
  /** A lesson to open at once ("Read the lesson" from the Questions tab). */
  initialOpenId?: string | null;
  /** "Practise this topic": the workspace's Questions tab, on this lesson's section. */
  onPractise?: (lessonId: string) => void;
}) {
  const lessons = prep.lessons ?? [];
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const rewrite = useRewriteLessons(prep.id);
  const write = useWriteLesson(prep.id);
  const pending = lessonsPending(prep);
  const learned = lessons.filter((l) => l.learnedAt).length;
  const open = lessons.find((l) => l.id === openId) ?? null;

  const openLesson = (lesson: PrepLesson) => {
    setOpenId(lesson.id);
    if (lesson.status === 'PENDING') write.mutate(lesson.id);
  };

  // A lesson opened from the Questions tab is written if it isn't yet.
  const initial = lessons.find((l) => l.id === initialOpenId);
  useEffect(() => {
    if (initial?.status === 'PENDING') write.mutate(initial.id);
    // Only when the workspace opens it.
  }, [initialOpenId]);

  // "Read the lesson" from a practice section opens it here.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const lesson = (prep.lessons ?? []).find((l) => l.id === id);
      if (lesson) openLesson(lesson);
    };
    window.addEventListener('offerpath:open-lesson', onOpen);
    return () => window.removeEventListener('offerpath:open-lesson', onOpen);
  });

  return (
    <Panel
      title="Learn first"
      action={
        lessons.length > 0 ? (
          <div className="row g3 items-center">
            <span className="t-caption">
              {learned}/{lessons.length} learned
            </span>
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              loading={rewrite.isPending}
              onClick={() => rewrite.mutate()}
            >
              List again
            </Button>
          </div>
        ) : null
      }
    >
      {rewrite.error ? (
        <Alert status="error" className="mb3">
          {describeError(rewrite.error)}
        </Alert>
      ) : null}
      {lessons.length === 0 ? (
        pending ? (
          <div className="row items-center g3" role="status" aria-live="polite">
            <UiSpinner label="Listing" />
            <span className="t-small">
              Listing the skills this job asks for, in learning order…
            </span>
          </div>
        ) : (
          <div className="row items-center g3 wrap">
            <span className="t-small">
              Learn each skill the job asks for before you answer the questions.
            </span>
            <Button size="sm" loading={rewrite.isPending} onClick={() => rewrite.mutate()}>
              List what to learn
            </Button>
          </div>
        )
      ) : (
        <>
          <p className="t-small" style={{ margin: '0 0 12px' }}>
            Every skill in the job description, in the order to learn it. Open one to read its
            lesson, then mark it learned. The practice questions are below.
          </p>
          <ProgressBar
            pct={(learned / lessons.length) * 100}
            thin
            label={`${learned} of ${lessons.length} lessons learned`}
          />
          <div className="col g4 mt3" aria-label="Lessons" role="group">
            {lessonAreas(lessons).map((area) => (
              <section key={area.name} aria-label={area.name} className="col g2">
                {area.name ? (
                  <h3 className="kv-label row items-center g2" style={{ margin: 0 }}>
                    {area.name}
                    <span className="t-caption">
                      {area.lessons.filter((l) => l.learnedAt).length}/{area.lessons.length} learned
                    </span>
                  </h3>
                ) : null}
                <ul className="prep-lessons">
                  {area.lessons.map((lesson) => (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        className={`prep-lesson-card${lesson.id === openId ? ' is-open' : ''}`}
                        aria-pressed={lesson.id === openId}
                        onClick={() => openLesson(lesson)}
                      >
                        <span className="row items-center g2 wrap">
                          <span className="t-caption">{lessons.indexOf(lesson) + 1}</span>
                          <span className="t-h4" style={{ fontSize: 13.5 }}>
                            {lesson.topic}
                          </span>
                        </span>
                        <span className="row g2 wrap mt1">
                          <Badge
                            size="sm"
                            variant={lesson.familiarity === 'NEW' ? 'warning' : 'neutral'}
                          >
                            {lesson.familiarity === 'NEW' ? 'New to you' : 'Refresh'}
                          </Badge>
                          {lesson.learnedAt ? (
                            <Badge size="sm" variant="success" icon="check">
                              Learned
                            </Badge>
                          ) : lesson.status === 'WRITING' ? (
                            <Badge size="sm" variant="info">
                              Writing…
                            </Badge>
                          ) : null}
                        </span>
                        <span className="t-caption mt1">{lesson.why}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {open ? (
            <LessonView
              prep={prep}
              lesson={open}
              writing={write.isPending}
              writeError={write.error}
              onWrite={() => write.mutate(open.id)}
              onPractise={onPractise}
              onNext={() => {
                const next = lessons[lessons.indexOf(open) + 1];
                if (next) openLesson(next);
                else setOpenId(null);
              }}
            />
          ) : null}
        </>
      )}
    </Panel>
  );
}

function LessonView({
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
  onPractise?: (lessonId: string) => void;
}) {
  const mark = useMarkLesson(prep.id);
  const assistant = useAssistant();
  const readInDepth = useReadInDepth(prep.id);
  const navigate = useLearnNavigate();
  const techs = lesson.technologies ?? [];
  // A Learn plugin that teaches the topic hands-on comes first (docs/learn.md).
  const hands = pluginLessonsFor(lesson.topic);
  const goDeep = (choice: { technologyId?: string; pluginId?: string } = {}) =>
    readInDepth.mutate(
      { lessonId: lesson.id, ...choice },
      {
        onSuccess: (to) =>
          navigate(
            'pluginId' in to
              ? to.lessonId
                ? learnPaths.learnLesson(to.pluginId, to.lessonId)
                : learnPaths.learnPlugin(to.pluginId)
              : learnPaths.technology(to.technologyId),
          ),
      },
    );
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

      <div className="row g2 wrap items-center mt2">
        <span className="t-caption">Read in depth in Learn:</span>
        {hands.length > 0 ? (
          hands.map((h) => (
            <Button
              key={h.pluginId}
              size="sm"
              variant="secondary"
              icon="learn"
              loading={readInDepth.isPending && readInDepth.variables?.pluginId === h.pluginId}
              onClick={() => goDeep({ pluginId: h.pluginId })}
              title="Practise it hands-on: write the code, the checks tell you at once"
            >
              {h.name}
            </Button>
          ))
        ) : techs.length > 0 ? (
          techs.map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant="secondary"
              icon="learn"
              loading={readInDepth.isPending && readInDepth.variables?.technologyId === t.id}
              onClick={() => goDeep({ technologyId: t.id })}
            >
              {t.name}
            </Button>
          ))
        ) : (
          <Button
            size="sm"
            variant="secondary"
            icon="learn"
            loading={readInDepth.isPending}
            onClick={() => goDeep()}
            title="Adds it to your technologies; Learn writes its concepts"
          >
            Read in depth
          </Button>
        )}
        {readInDepth.error ? (
          <span className="t-caption" style={{ color: 'var(--error)' }}>
            {describeError(readInDepth.error)}
          </span>
        ) : null}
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

/** Plugin lessons that teach a topic, one per plugin, lesson-level matches first. */
function pluginLessonsFor(topic: string): { pluginId: string; name: string }[] {
  return matchSkill(topic, catalogue).map((m) => {
    const plugin = catalogue.find((p) => p.manifest.id === m.pluginId)!;
    const lesson =
      m.lessonIds.length < plugin.lessons.length
        ? plugin.lessons.find((l) => l.id === m.lessonIds[0])
        : undefined;
    return {
      pluginId: m.pluginId,
      name: lesson ? `${plugin.manifest.title} · ${lesson.title}` : plugin.manifest.title,
    };
  });
}
