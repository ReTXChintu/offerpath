import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ChromeExtension } from '../components/ChromeExtension';
import type { BrowserStatus, CandidateProfile } from '../types';
import { renderHunt, setupStatus } from './harness';

const base = setupStatus().browser;
const work = { installId: 'w', email: 'work@gmail.com', code: '482913' };
const mine = { installId: 'p', email: 'ada.lovelace@gmail.com', code: '105577' };

function renderPanel(browser: Partial<BrowserStatus>) {
  const status = { ...base, ...browser };
  return renderHunt(<ChromeExtension />, {
    get_browser_status: () => status,
    get_setup_status: () => setupStatus(),
    get_candidate_profile: () =>
      ({ personal: { email: 'AdaLovelace@gmail.com' } }) as CandidateProfile,
    pair_browser_profile: ({ installId }) => ({
      ...status,
      requests: [],
      connected: true,
      paired: { installId, email: mine.email },
    }),
    refuse_browser_profile: () => ({ ...status, requests: [] }),
    unpair_browser: () => ({ ...status, paired: null, connected: false }),
  });
}

describe("Offerpath's Chrome extension", () => {
  it('says how to install it, and which folder to load', async () => {
    renderPanel({});
    expect(await screen.findByText(base.folder)).toBeInTheDocument();
    expect(screen.getByText('Load unpacked')).toBeInTheDocument();
    expect(
      screen.getByText(/automatic Gmail checks and job-site updates wait/),
    ).toBeInTheDocument();
  });

  it('uses only the profile the user approves, and warns about another email', async () => {
    const user = userEvent.setup();
    const { callsTo } = renderPanel({ requests: [mine, work] });
    expect(await screen.findByText('105577')).toBeInTheDocument();
    // Only the work profile isn't the candidate's own address.
    expect(await screen.findAllByText(/not the email in your profile/)).toHaveLength(1);
    await user.click(screen.getAllByRole('button', { name: 'Use this profile' })[0]!);
    await waitFor(() => expect(callsTo('pair_browser_profile')).toEqual([{ installId: 'p' }]));
  });

  it('says to open Chrome when the profile in use is closed, and can disconnect it', async () => {
    const user = userEvent.setup();
    const { callsTo } = renderPanel({ paired: { installId: 'p', email: mine.email } });
    expect(await screen.findByText('Not connected')).toBeInTheDocument();
    expect(screen.getByText(/Open Chrome with this profile/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(callsTo('unpair_browser')).toHaveLength(1));
  });
});
