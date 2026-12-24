import { Button, Icon } from '@offerpath/ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { learnPaths, useLearnNavigate } from '../context';
import {
  useAskAssistant,
  useAssistantMessages,
  useClearAssistant,
  type AssistantActionResult,
  type AssistantMessage,
} from '../lib/assistant';

import { describeError } from './AiOffline';
import { Markdown } from './Markdown';
import { appendSpoken, SpeakButton } from './SpeakButton';
import { Spinner } from './ui';

/**
 * Offerpath's assistant, on every page (docs/assistant.md).
 *
 * A button in the top bar opens a panel beside your work. Ask anything in
 * plain language — "what is exponential backoff?", "add exponential backoff
 * to my learning today", "remind me tomorrow at 7 pm to revise GraphQL" —
 * and it answers, or does it and says what it did, with a link to it.
 *
 * Pages describe what they show with `useAssistantScreen`, so "explain
 * what I missed here" is answerable. What it can do is a short, fixed list
 * the API checks; it can't apply, approve, send or change settings.
 */

interface Screen {
  page: string;
  text: string | null;
}

interface AssistantControl {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Opens the panel and sends `message` at once. */
  ask: (message: string) => void;
  /** Pages register what they show; the last one mounted wins. */
  register: (id: symbol, screen: Screen | null) => void;
}

const AssistantContext = createContext<AssistantControl | null>(null);

export function useAssistant(): AssistantControl | null {
  return useContext(AssistantContext);
}

/**
 * Describes the current page to the assistant while it is mounted. `text` is
 * what is on screen, in a few lines; null when there is nothing worth saying.
 */
export function useAssistantScreen(page: string, text: string | null): void {
  const control = useContext(AssistantContext);
  const id = useRef(Symbol(page)).current;
  useEffect(() => {
    control?.register(id, { page, text });
  }, [control, id, page, text]);
  useEffect(() => () => control?.register(id, null), [control, id]);
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const screens = useRef(new Map<symbol, Screen>());

  const register = useCallback((id: symbol, screen: Screen | null) => {
    if (screen) screens.current.set(id, screen);
    else screens.current.delete(id);
  }, []);

  const control = useMemo<AssistantControl>(
    () => ({
      open,
      setOpen,
      ask: (message) => {
        setOpen(true);
        setPending(message);
      },
      register,
    }),
    [open, register],
  );

  // Ctrl+J (Cmd+J) opens and closes it from anywhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const current = () => [...screens.current.values()].at(-1) ?? null;

  return (
    <AssistantContext.Provider value={control}>
      {children}
      {open ? (
        <AssistantPanel
          onClose={() => setOpen(false)}
          screen={current}
          pending={pending}
          onPendingTaken={() => setPending(null)}
        />
      ) : null}
    </AssistantContext.Provider>
  );
}

/** The top bar's button. */
export function AssistantButton() {
  const control = useAssistant();
  if (!control) return null;
  return (
    <button
      type="button"
      className="assistant-topbar-btn"
      aria-pressed={control.open}
      onClick={() => control.setOpen(!control.open)}
      title="Ask Offerpath (Ctrl+J)"
    >
      <Icon name="sparkles" size={15} />
      <span>Ask Offerpath</span>
    </button>
  );
}

const EXAMPLES = [
  'Explain exponential backoff with jitter, with a small example',
  'Add exponential backoff to my learning today',
  'Remind me tomorrow at 7 pm to revise GraphQL',
  'What should I focus on before my next interview?',
];

function AssistantPanel({
  onClose,
  screen,
  pending,
  onPendingTaken,
}: {
  onClose: () => void;
  screen: () => Screen | null;
  pending: string | null;
  onPendingTaken: () => void;
}) {
  const [draft, setDraft] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const { data: messages, isLoading } = useAssistantMessages(true);
  const ask = useAskAssistant();
  const clear = useClearAssistant();
  const navigate = useLearnNavigate();
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const shown = screen();

  // The shell narrows beside the panel, as it does for the concept assistant.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.assistant = 'open';
    inputRef.current?.focus();
    return () => {
      delete root.dataset.assistant;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const bottom = bottomRef.current;
    if (typeof bottom?.scrollIntoView !== 'function') return;
    try {
      bottom.scrollIntoView({ block: 'end' });
    } catch {
      // Scrolling is a convenience.
    }
  }, [messages?.length, ask.isPending]);

  const send = (text: string) => {
    const message = text.trim();
    if (!message || ask.isPending) return;
    setFailure(null);
    const now = screen();
    ask.mutate(
      { message, page: now?.page ?? null, screen: now?.text ?? null },
      {
        // Cleared only once answered: a failure must not cost what was typed.
        onSuccess: (added) => {
          setDraft((d) => (d.trim() === message ? '' : d));
          const go = added.flatMap((m) => m.actions).find((a) => a.ok && a.navigate && a.link);
          if (go?.link) navigate(pathFor(go.link));
        },
        onError: (error) => {
          setDraft(message);
          setFailure(describeError(error));
        },
      },
    );
  };

  // A message asked for from elsewhere ("Learn it" on a page). Once: an
  // effect may run twice on mount, and a message must not be sent twice.
  const taken = useRef<string | null>(null);
  useEffect(() => {
    if (!pending) {
      taken.current = null;
      return;
    }
    if (taken.current === pending) return;
    taken.current = pending;
    onPendingTaken();
    send(pending);
  }, [pending]);

  const thread = messages ?? [];

  return (
    <aside className="assistant-panel offerpath-assistant" aria-label="Ask Offerpath">
      <div className="row items-center justify-between g2 p3" style={{ flexShrink: 0 }}>
        <div className="col" style={{ minWidth: 0 }}>
          <span className="t-h4 row items-center g2">
            <Icon name="sparkles" size={15} /> Ask Offerpath
          </span>
          <span className="t-caption mt1">
            {shown?.text ? `Sees this page: ${shown.page}` : 'Answers, and does things for you'}
          </span>
        </div>
        <div className="row items-center g1">
          {thread.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              loading={clear.isPending}
              onClick={() => clear.mutate()}
            >
              New chat
            </Button>
          ) : null}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={16} />
          </button>
        </div>
      </div>
      <div className="divider" />

      <div className="col g4 flex-1 scroll-y p3" style={{ minHeight: 0 }}>
        {isLoading ? (
          <Spinner label="Loading" />
        ) : thread.length === 0 ? (
          <div className="col g3">
            <p className="t-small" style={{ margin: 0 }}>
              Ask anything in plain language. It can explain an idea, add a topic to today&apos;s
              learning, put something on your calendar, add a practice question to an interview
              prep, or open a page. It can&apos;t apply to jobs, approve applications or change your
              settings.
            </p>
            <div className="col g2">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="assistant-example"
                  onClick={() => send(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        ) : (
          thread.map((message) => (
            <Message key={message.id} message={message} onOpen={(l) => navigate(pathFor(l))} />
          ))
        )}
        {ask.isPending ? (
          <div className="col g1">
            {ask.variables ? <div className="assistant-bubble">{ask.variables.message}</div> : null}
            <Spinner label="Thinking" />
          </div>
        ) : null}
        {failure ? (
          <div className="t-small" role="alert" style={{ color: 'var(--error)' }}>
            {failure}
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <div className="divider" />
      <div className="col g2 p3" style={{ flexShrink: 0 }}>
        <textarea
          ref={inputRef}
          className="textarea"
          rows={3}
          value={draft}
          aria-label="Message"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send(draft);
            }
          }}
          placeholder="Ask, or tell it what to do…"
        />
        <div className="row g2 items-start">
          <SpeakButton
            target={inputRef}
            disabled={ask.isPending}
            onText={(spoken) => setDraft((d) => appendSpoken(d, spoken))}
          />
          <Button size="sm" icon="send" onClick={() => send(draft)} disabled={ask.isPending}>
            Send
          </Button>
        </div>
      </div>
    </aside>
  );
}

function Message({
  message,
  onOpen,
}: {
  message: AssistantMessage;
  onOpen: (link: NonNullable<AssistantActionResult['link']>) => void;
}) {
  if (message.role === 'user') {
    return <div className="assistant-bubble">{message.content}</div>;
  }
  return (
    <div className="col g2">
      <Markdown content={message.content} />
      {message.actions.map((action, index) => (
        <div
          key={index}
          className={`assistant-action ${action.ok ? 'is-ok' : 'is-failed'}`}
          role="status"
        >
          <Icon name={action.ok ? 'check' : 'x'} size={14} />
          <span style={{ flex: 1, minWidth: 0 }}>{action.summary}</span>
          {action.ok && action.link && !action.navigate ? (
            <Button size="sm" variant="ghost" onClick={() => onOpen(action.link!)}>
              Open
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** The app path for one of the assistant's page names. */
export function pathFor(link: { page: string; id?: string }): string {
  switch (link.page) {
    case 'calendar':
      return learnPaths.calendar;
    case 'interview-preps':
      return learnPaths.interviewPreps;
    case 'interview-prep':
      return link.id ? learnPaths.interviewPrep(link.id) : learnPaths.interviewPreps;
    case 'applications':
      return link.id ? learnPaths.application(link.id) : learnPaths.applications;
    case 'jobs':
      return '/jobs';
    case 'roadmap':
      return learnPaths.roadmap;
    case 'learn':
      return learnPaths.learn;
    case 'learn-lesson': {
      // START_LESSON: "pluginId/lessonId", or a plugin alone.
      const [pluginId, lessonId] = (link.id ?? '').split('/');
      if (!pluginId) return learnPaths.learn;
      return lessonId
        ? learnPaths.learnLesson(pluginId, lessonId)
        : learnPaths.learnPlugin(pluginId);
    }
    case 'practice':
      return learnPaths.practice;
    case 'progress':
      return learnPaths.progress;
    case 'settings':
      return learnPaths.settings;
    default:
      return learnPaths.today;
  }
}
