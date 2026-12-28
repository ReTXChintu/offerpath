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
  isNavigationAction,
  useAskAssistant,
  useAssistantMessages,
  useClearAssistant,
  useDecideAssistantAction,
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
 * A button (or Ctrl+J) opens a panel beside your work. Ask anything in
 * plain language — "what is exponential backoff?", "add exponential backoff
 * to my learning today", "remind me tomorrow at 7 pm to revise GraphQL" —
 * and it answers, or proposes what it would do: each change waits on a
 * "Confirm this change" card, and each page it would open on an Open
 * button. Nothing runs or moves without the user's click.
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

type Link = NonNullable<AssistantActionResult['link']>;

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
  const decide = useDecideAssistantAction();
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
    // `confirm`: what it would do comes back as proposals; nothing runs
    // until the user presses Confirm (or Open) on each.
    ask.mutate(
      { message, page: now?.page ?? null, screen: now?.text ?? null, confirm: true },
      {
        // Cleared only once answered: a failure must not cost what was typed.
        onSuccess: () => setDraft((d) => (d.trim() === message ? '' : d)),
        onError: (error) => {
          setDraft(message);
          setFailure(describeError(error));
        },
      },
    );
  };

  const onDecide = (messageId: string, index: number, decision: 'confirm' | 'cancel') => {
    if (decide.isPending) return;
    setFailure(null);
    decide.mutate(
      { messageId, index, decision },
      {
        onSuccess: (message) => {
          const outcome = message.actions[index];
          // A confirmed "open" goes there: the click was the confirmation.
          if (
            decision === 'confirm' &&
            outcome?.ok &&
            outcome.link &&
            isNavigationAction(outcome.type)
          ) {
            navigate(pathFor(outcome.link));
          }
        },
        onError: (error) => setFailure(describeError(error)),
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
  const deciding = decide.isPending ? decide.variables : undefined;

  return (
    <aside className="assistant-panel offerpath-assistant" aria-label="Ask Offerpath">
      <header className="assistant-head">
        <Icon name="sparkles" size={18} className="assistant-head-mark" />
        <strong className="assistant-head-title">Ask Offerpath</strong>
        {shown?.text ? (
          <span className="assistant-sees" title="It reads what this page shows">
            Sees: {shown.page}
          </span>
        ) : null}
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
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close Ask Offerpath"
        >
          <Icon name="x" size={16} />
        </button>
      </header>

      <div className="assistant-thread">
        {isLoading ? (
          <Spinner label="Loading" />
        ) : thread.length === 0 ? (
          <p className="assistant-intro">
            Ask anything in plain language. It can explain an idea, and it can offer to add a topic
            to today&apos;s learning, put something on your calendar, add a practice question to an
            interview prep, or open a page. Nothing changes until you press <strong>Confirm</strong>
            . It can&apos;t apply to jobs, approve applications or change your settings.
          </p>
        ) : (
          thread.map((message) => (
            <Message
              key={message.id}
              message={message}
              onOpen={(l) => navigate(pathFor(l))}
              onDecide={(index, decision) => onDecide(message.id, index, decision)}
              deciding={deciding && deciding.messageId === message.id ? deciding.index : undefined}
              busy={decide.isPending}
            />
          ))
        )}
        {ask.isPending ? (
          <div className="col g2">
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

      <footer className="assistant-foot">
        <div className="assistant-suggestions" aria-label="Suggestions">
          {(thread.length === 0 ? EXAMPLES : EXAMPLES.slice(2)).map((example) => (
            <button
              key={example}
              type="button"
              className="assistant-example"
              disabled={ask.isPending}
              onClick={() => send(example)}
            >
              {example}
            </button>
          ))}
        </div>
        <div className="assistant-composer">
          <textarea
            ref={inputRef}
            className="assistant-input"
            rows={2}
            value={draft}
            aria-label="Message to Ask Offerpath"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send(draft);
              }
            }}
            placeholder="Ask, or tell me what to do…"
          />
          <SpeakButton
            target={inputRef}
            disabled={ask.isPending}
            onText={(spoken) => setDraft((d) => appendSpoken(d, spoken))}
          />
          <button
            type="button"
            className="assistant-send"
            aria-label="Send"
            onClick={() => send(draft)}
            disabled={ask.isPending}
          >
            <Icon name="arrowRight" size={16} />
          </button>
        </div>
      </footer>
    </aside>
  );
}

function Message({
  message,
  onOpen,
  onDecide,
  deciding,
  busy,
}: {
  message: AssistantMessage;
  onOpen: (link: Link) => void;
  onDecide: (index: number, decision: 'confirm' | 'cancel') => void;
  /** The action whose decision is being sent. */
  deciding?: number;
  busy: boolean;
}) {
  if (message.role === 'user') {
    return <div className="assistant-bubble">{message.content}</div>;
  }
  return (
    <div className="col g2">
      <Markdown content={message.content} />
      {message.actions.map((action, index) => {
        if (action.status === 'proposed') {
          const open = isNavigationAction(action.type);
          return (
            <div
              key={index}
              className={`assistant-confirm${open ? ' is-open' : ''}`}
              role="group"
              aria-label={open ? 'Open a page' : 'Confirm this change'}
            >
              {open ? null : (
                <strong className="assistant-confirm-title">Confirm this change</strong>
              )}
              <span className="assistant-confirm-text">{action.summary}</span>
              <div className="row g2 wrap">
                <button
                  type="button"
                  className={open ? 'btn btn-primary btn-sm' : 'btn btn-highlight btn-sm'}
                  disabled={busy}
                  aria-busy={deciding === index || undefined}
                  onClick={() => onDecide(index, 'confirm')}
                >
                  {open ? 'Open' : 'Confirm'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => onDecide(index, 'cancel')}
                >
                  Cancel
                </button>
              </div>
            </div>
          );
        }
        if (action.status === 'deciding') {
          return (
            <div key={index} className="assistant-action" role="status">
              <span className="spinner spinner-sm" aria-hidden="true" />
              <span style={{ flex: 1, minWidth: 0 }}>Working on it: {action.summary}</span>
            </div>
          );
        }
        const cancelled = action.status === 'cancelled';
        return (
          <div
            key={index}
            className={`assistant-action ${cancelled ? 'is-cancelled' : action.ok ? 'is-ok' : 'is-failed'}`}
            role="status"
          >
            <Icon name={cancelled ? 'circleSlash' : action.ok ? 'check' : 'x'} size={14} />
            <span style={{ flex: 1, minWidth: 0 }}>{action.summary}</span>
            {action.ok && action.link ? (
              <Button size="sm" variant="ghost" onClick={() => onOpen(action.link!)}>
                Open
              </Button>
            ) : null}
          </div>
        );
      })}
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
      // Roadmap merged into Path (docs/surfaces.md).
      return learnPaths.learnPath;
    case 'review':
      return learnPaths.review;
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
