import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

import { cx } from '../cx';
import { Button, type ButtonVariant } from './Button';
import { Kbd } from './Display';

// ---- Line-by-line correction rows ---------------------------------------------------------

export type CorrectionVerdict = 'good' | 'better' | 'wrong';

export interface CorrectionRow {
  verdict: CorrectionVerdict;
  /** What the user said or wrote. Struck through when `fix` is given. */
  text: ReactNode;
  /** The better line, shown under the struck one. */
  fix?: ReactNode;
  /** Why, in a few words. */
  note?: ReactNode;
}

const VERDICT: Record<CorrectionVerdict, { mark: string; label: string }> = {
  good: { mark: '✓', label: 'Good line' },
  better: { mark: '~', label: 'Can be better' },
  wrong: { mark: '✗', label: 'Wrong' },
};

/**
 * An answer, corrected line by line: a mark, the line (struck, with the better
 * one under it), and a short note. Used by prep grading, mock reports and the
 * Review queue.
 */
export function CorrectionRows({ rows, label }: { rows: CorrectionRow[]; label?: string }) {
  return (
    <div className="correction-rows" role="list" aria-label={label ?? 'Line-by-line correction'}>
      {rows.map((row, i) => {
        const v = VERDICT[row.verdict];
        return (
          <div key={i} role="listitem" className={`correction-row is-${row.verdict}`}>
            <span className="correction-mark" aria-label={v.label} role="img">
              {v.mark}
            </span>
            <span className="correction-text">
              {row.fix ? (
                <>
                  <s>{row.text}</s>
                  <span className="correction-fix">{row.fix}</span>
                </>
              ) : (
                row.text
              )}
            </span>
            <span className="correction-note">{row.note}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---- Card list with keyboard shortcuts ----------------------------------------------------

export interface CardListAction<T> {
  /** One letter, e.g. "a" for Approve. */
  key: string;
  label: string;
  variant?: ButtonVariant;
  /** May return a promise: no other action runs until it settles. */
  run: (item: T) => unknown;
  disabled?: (item: T) => boolean;
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    !!target.closest('[role="dialog"]')
  );
}

/**
 * A list of cards to work through by keyboard: J/K or the arrows move, Enter
 * opens, and each action's letter (A approve, E edit, R reject…) runs it on the
 * selected card. Actions run **one at a time**: while one is busy the others
 * are disabled, so a queue is approved strictly one by one.
 *
 * `global` listens on the whole window (ignoring typing and dialogs) instead of
 * only while the list has focus.
 */
export function CardList<T>({
  items,
  getKey,
  renderItem,
  actions = [],
  onOpen,
  label,
  selectedKey,
  onSelectedChange,
  empty,
  global = false,
}: {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T, state: { selected: boolean; busy: boolean }) => ReactNode;
  actions?: CardListAction<T>[];
  onOpen?: (item: T) => void;
  label: string;
  /** Controlled selection; otherwise the first item starts selected. */
  selectedKey?: string | null;
  onSelectedChange?: (key: string) => void;
  empty?: ReactNode;
  global?: boolean;
}) {
  const id = useId();
  const [ownKey, setOwnKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  const keys = items.map(getKey);
  const wanted = selectedKey !== undefined ? selectedKey : ownKey;
  const current = wanted && keys.includes(wanted) ? wanted : (keys[0] ?? null);
  const index = current ? keys.indexOf(current) : -1;

  const select = useCallback(
    (key: string) => {
      setOwnKey(key);
      onSelectedChange?.(key);
      const el = listRef.current?.querySelector(`[data-card-key="${CSS.escape(key)}"]`);
      if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
        (el as HTMLElement).scrollIntoView({ block: 'nearest' });
      }
    },
    [onSelectedChange],
  );

  const runAction = useCallback(async (action: CardListAction<T>, item: T) => {
    if (busyRef.current || action.disabled?.(item)) return;
    busyRef.current = true;
    setBusy(action.key);
    try {
      await action.run(item);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }, []);

  const handleKey = useCallback(
    (event: KeyboardEvent | ReactKeyboardEvent): boolean => {
      if (event.ctrlKey || event.metaKey || event.altKey) return false;
      const item = index >= 0 ? items[index] : undefined;
      const k = event.key.toLowerCase();
      if (k === 'arrowdown' || k === 'j') {
        const next = keys[Math.min(index + 1, keys.length - 1)];
        if (next) select(next);
        return true;
      }
      if (k === 'arrowup' || k === 'k') {
        const prev = keys[Math.max(index - 1, 0)];
        if (prev) select(prev);
        return true;
      }
      if (k === 'enter' && item && onOpen) {
        onOpen(item);
        return true;
      }
      const action = actions.find((a) => a.key.toLowerCase() === k);
      if (action && item) {
        void runAction(action, item);
        return true;
      }
      return false;
    },
    [actions, index, items, keys, onOpen, runAction, select],
  );

  useEffect(() => {
    if (!global) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTyping(event.target)) return;
      if (handleKey(event)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [global, handleKey]);

  if (items.length === 0) return <>{empty ?? null}</>;

  return (
    <div className="card-list-wrap">
      <div
        ref={listRef}
        className="card-list"
        role="listbox"
        aria-label={label}
        tabIndex={0}
        aria-activedescendant={current ? `${id}-${index}` : undefined}
        onKeyDown={(event) => {
          if (global || isTyping(event.target)) return;
          if (handleKey(event)) event.preventDefault();
        }}
      >
        {items.map((item, i) => {
          const key = keys[i]!;
          const selected = key === current;
          return (
            <div
              key={key}
              id={`${id}-${i}`}
              data-card-key={key}
              role="option"
              aria-selected={selected}
              className={cx('card-list-item', selected && 'is-selected')}
              onClick={() => select(key)}
              onDoubleClick={() => onOpen?.(item)}
            >
              <div className="card-list-body">{renderItem(item, { selected, busy: !!busy })}</div>
              {selected && actions.length > 0 ? (
                <div className="card-list-actions" onClick={(e) => e.stopPropagation()}>
                  {actions.map((action) => (
                    <Button
                      key={action.key}
                      size="sm"
                      variant={action.variant ?? 'secondary'}
                      loading={busy === action.key}
                      disabled={(!!busy && busy !== action.key) || !!action.disabled?.(item)}
                      onClick={() => void runAction(action, item)}
                      aria-keyshortcuts={action.key.toUpperCase()}
                    >
                      {action.label}
                      <Kbd>{action.key.toUpperCase()}</Kbd>
                    </Button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="card-list-legend t-caption" aria-hidden>
        <span>
          <Kbd>J</Kbd> <Kbd>K</Kbd> move
        </span>
        {onOpen ? (
          <span>
            <Kbd>Enter</Kbd> open
          </span>
        ) : null}
        {actions.map((a) => (
          <span key={a.key}>
            <Kbd>{a.key.toUpperCase()}</Kbd> {a.label.toLowerCase()}
          </span>
        ))}
      </div>
    </div>
  );
}
