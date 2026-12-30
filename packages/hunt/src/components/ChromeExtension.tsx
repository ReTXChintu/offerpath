import { Button, Panel, Spinner } from '@offerpath/ui';

import { useAppName } from '../client';
import {
  useBrowserPairing,
  useBrowserStatus,
  useOpenPath,
  useProfile,
  useSetupStatus,
} from '../queries';
import type { PairingRequest } from '../types';
import { ErrorBanner, InfoBanner } from './common';

/** Gmail ignores dots and capitals in its own addresses (as in the core). */
function sameMailbox(a: string, b: string): boolean {
  const plain = (s: string) => {
    const [name = '', host = ''] = s.trim().toLowerCase().split('@');
    return `${host === 'gmail.com' ? name.replaceAll('.', '') : name}@${host}`;
  };
  return plain(a) === plain(b);
}

/**
 * Offerpath's own Chrome extension: how to install it, the Chrome profile
 * that asks to be used (approved here, once), and the one in use.
 */
export function ChromeExtension() {
  const appName = useAppName();
  const status = useBrowserStatus();
  const setup = useSetupStatus();
  const profile = useProfile();
  const pairing = useBrowserPairing();
  const openPath = useOpenPath();
  const browser = status.data;
  const ownEmail = profile.data?.personal.email ?? '';
  const usesClaudes = Boolean(setup.data?.chrome.extensionInstalled);

  const request = (r: PairingRequest) => (
    <div key={r.installId} className="row g3 mb3" style={{ flexWrap: 'wrap' }}>
      <div className="grow">
        <strong>{r.email || 'A Chrome profile without a Google account'}</strong>
        <div className="t-small text-muted">
          Code <strong className="mono">{r.code}</strong>. Approve it only if the extension shows
          the same code.
        </div>
        {r.email && ownEmail && !sameMailbox(r.email, ownEmail) ? (
          <div className="t-small text-warning">
            This is not the email in your profile ({ownEmail}). Is it the Chrome profile you apply
            for jobs with?
          </div>
        ) : null}
      </div>
      <Button
        size="sm"
        disabled={pairing.approve.isPending}
        onClick={() => pairing.approve.mutate(r.installId)}
      >
        Use this profile
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pairing.refuse.isPending}
        onClick={() => pairing.refuse.mutate(r.installId)}
      >
        Refuse
      </Button>
    </div>
  );

  return (
    <Panel title={`${appName}'s Chrome extension`}>
      {status.error ? (
        <ErrorBanner error={status.error} onRetry={() => void status.refetch()} />
      ) : null}
      <ErrorBanner
        error={pairing.approve.error ?? pairing.refuse.error ?? pairing.unpair.error}
        title="That didn't work"
      />
      {status.isPending ? <Spinner size="sm" /> : null}
      {browser ? (
        <>
          {!browser.listening ? (
            <InfoBanner status="warning" title="The extension can't connect">
              {appName} couldn't open a local port on this computer. Close other copies of {appName}{' '}
              and start it again.
            </InfoBanner>
          ) : null}
          {browser.requests.length > 0 ? (
            <div role="group" aria-label="Chrome profiles that want to connect">
              {browser.requests.map(request)}
            </div>
          ) : null}
          {browser.paired ? (
            <div className="row g3" style={{ flexWrap: 'wrap' }}>
              <div className="grow">
                <strong className={browser.connected ? 'text-success' : 'text-warning'}>
                  {browser.connected ? 'Connected' : 'Not connected'}
                </strong>
                {': '}
                {browser.paired.email || 'a Chrome profile without a Google account'}
                <div className="t-small text-muted">
                  {browser.connected
                    ? `${appName} works only in this Chrome profile, in a window of its own.`
                    : 'Open Chrome with this profile. It connects by itself within half a minute.'}
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={pairing.unpair.isPending}
                onClick={() => pairing.unpair.mutate()}
              >
                Disconnect
              </Button>
            </div>
          ) : browser.requests.length === 0 ? (
            <>
              <ol className="t-small" style={{ margin: '0 0 12px', paddingLeft: 20 }}>
                <li>Open Chrome with the profile you apply for jobs with, and no other.</li>
                <li>
                  In that window, open <span className="mono">chrome://extensions</span> and turn on{' '}
                  <b>Developer mode</b> (top right).
                </li>
                <li>
                  Click <b>Load unpacked</b> and choose this folder:{' '}
                  <span className="mono">{browser.folder}</span>
                </li>
                <li>Come back here and approve the profile.</li>
              </ol>
              <div className="row g2">
                <Button size="sm" onClick={() => openPath.mutate(browser.folder)}>
                  Open the folder
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void navigator.clipboard.writeText(browser.folder)}
                >
                  Copy its path
                </Button>
              </div>
              <p className="t-small text-muted" style={{ marginBottom: 0 }}>
                Until then, the automatic Gmail checks and job-site updates wait: they could open
                the wrong Chrome profile.
                {usesClaudes
                  ? ` What you start yourself uses the Claude in Chrome extension, in whichever Chrome profile that one is connected.`
                  : ''}
              </p>
            </>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
