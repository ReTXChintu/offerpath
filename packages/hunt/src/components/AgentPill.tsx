import { Dot, IconButton, type DotTone } from '@offerpath/ui';

import { useActivity } from '../activity';
import { AGENT_STATE_LABELS, isAgentRunning } from '../logic';
import {
  useAgentStatus,
  usePauseAgent,
  useResumeAgent,
  useSetupStatus,
  useStopJobHunt,
} from '../queries';
import type { AgentStatus } from '../types';
import { HuntLink } from './common';

function tone(s: AgentStatus | undefined, running: boolean): DotTone {
  if (!s) return 'neutral';
  if (s.state === 'FAILED') return 'error';
  if (running) return s.paused ? 'warning' : 'success';
  if (['WAITING_FOR_APPROVAL', 'WAITING_FOR_USER', 'MANUAL_ACTION_REQUIRED'].includes(s.state))
    return 'warning';
  return 'neutral';
}

/**
 * The top bar's live agent pill (the redesign): what the desktop is doing
 * right now ("Applying · Razorpay · 40%"), with Pause / Resume and Stop while
 * it runs. A click opens the Agent page to watch it.
 */
export function AgentPill() {
  const status = useAgentStatus();
  const pause = usePauseAgent();
  const resume = useResumeAgent();
  const stop = useStopJobHunt();
  const activity = useActivity();
  const s = status.data;
  const running = s ? isAgentRunning(s.state) : false;
  const last = activity[activity.length - 1];
  const state = s ? (s.paused ? 'Paused' : AGENT_STATE_LABELS[s.state]) : 'Connecting';
  const detail = running ? (s?.currentActivity ?? last?.message ?? null) : null;
  const progress = running && s && s.progress !== null ? `${s.progress}%` : null;
  const text = [state, detail, progress].filter(Boolean).join(' · ');

  return (
    <span className="row items-center g1">
      <HuntLink
        to={{ to: 'agent' }}
        className={`status-pill agent-pill${running && !s?.paused ? ' is-live' : ''}`}
        title={s?.error ?? `Agent: ${text}`}
      >
        <Dot tone={tone(s, running)} size="sm" />
        <span className="agent-pill-text">{text}</span>
        {s?.queued ? <span className="text-muted">· {s.queued} queued</span> : null}
        {s?.mock ? <span className="badge badge-warning badge-sm">MOCK</span> : null}
      </HuntLink>
      {running ? (
        <span className="agent-pill-actions">
          {s?.paused ? (
            <IconButton
              icon="play"
              size="sm"
              label="Resume the agent"
              onClick={() => resume.mutate()}
              disabled={resume.isPending}
            />
          ) : (
            <IconButton
              icon="pause"
              size="sm"
              label="Pause the agent"
              onClick={() => pause.mutate()}
              disabled={pause.isPending || s?.state === 'STOPPING'}
            />
          )}
          <IconButton
            icon="stop"
            size="sm"
            label="Stop the agent"
            onClick={() => stop.mutate()}
            disabled={stop.isPending || s?.state === 'STOPPING'}
          />
        </span>
      ) : null}
    </span>
  );
}

/** "Claude ready" / "Claude not signed in" beside the agent pill. */
export function ClaudeStatusText() {
  const setup = useSetupStatus();
  const c = setup.data?.claude;
  if (!c) return null;
  const ok = c.installed && c.authenticated;
  return (
    <HuntLink
      to={{ to: 'settings' }}
      className="status-text"
      title={c.error ?? (ok ? `Claude ${c.version ?? ''}`.trim() : 'Set up Claude')}
    >
      <Dot tone={ok ? 'success' : 'warning'} size="sm" />
      {ok ? 'Claude ready' : c.installed ? 'Claude not signed in' : 'Claude not found'}
    </HuntLink>
  );
}
