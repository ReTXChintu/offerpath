import type { InstallProgress } from '@offerpath/playgrounds';
import { Button, type ButtonProps } from '@offerpath/ui';

import { usePluginActions, type InstallState } from './data';

/** Bytes as "6.9 MB". */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

function progressText(p: InstallProgress): string {
  const of = p.total ? ` ${megabytes(p.done)} of ${megabytes(p.total)}` : '';
  switch (p.stage) {
    case 'node':
      return `Getting Node for the desktop helper…${of}`;
    case 'download':
      return `Downloading the plugin's packages…${of}`;
    case 'unpack':
      return 'Unpacking…';
    case 'files':
      return 'Installing the lessons…';
    default:
      return 'Done';
  }
}

/** How an install is going, or why it did not work. */
export function InstallNote({ state }: { state: InstallState }) {
  if (state.error)
    return (
      <span className="t-caption text-error" role="alert">
        {state.error}
      </span>
    );
  if (state.progress)
    return (
      <span className="t-caption" role="status">
        {progressText(state.progress)}
      </span>
    );
  return null;
}

/** Installs a plugin (its packages too, on the desktop) and says how it goes. */
export function InstallButton({
  pluginId,
  children,
  size,
  variant = 'primary',
}: {
  pluginId: string;
  children: string;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
}) {
  const actions = usePluginActions();
  const state = actions.state(pluginId);
  return (
    <span className="col g1 items-start" style={{ minWidth: 0 }}>
      <Button
        size={size}
        variant={variant}
        loading={state.busy === 'install'}
        onClick={() => actions.install(pluginId)}
      >
        {children}
      </Button>
      <InstallNote state={state} />
    </span>
  );
}
