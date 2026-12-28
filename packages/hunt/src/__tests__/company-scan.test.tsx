import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CompanyScanPage } from '../pages/CompanyScan';
import type { CompanyScan, ScannedJob } from '../types';
import { renderHunt } from './harness';

const NOW = '2026-12-28T09:00:00Z';

function scanned(over: Partial<ScannedJob> = {}): ScannedJob {
  return {
    id: '101',
    title: 'Senior Software Engineer - Node.js',
    location: 'Bengaluru, Karnataka, India',
    country: 'India',
    postedAt: '2026-12-20',
    workplace: 'Hybrid',
    department: null,
    url: 'https://careers.acme.test/job/101',
    description: 'Build REST APIs.',
    verdict: 'FIT',
    score: 83,
    requirements: [
      {
        text: 'REST APIs in Node.js',
        mustHave: true,
        status: 'MET',
        evidence: 'Node.js',
        note: 'Node.js in both jobs.',
      },
      {
        text: 'Web APIs in C# and .NET',
        mustHave: true,
        status: 'PARTLY',
        evidence: 'REST',
        note: "Related experience only: your profile doesn't name .net.",
      },
    ],
    pullsUp: ['Five years of full stack work'],
    pullsDown: ['No .NET in the profile'],
    gaps: ['.NET Web API'],
    reason: null,
    abroad: null,
    ...over,
  };
}

function scan(over: Partial<CompanyScan> = {}): CompanyScan {
  return {
    id: 'scan-1',
    userId: 'u',
    company: 'Acme',
    url: 'https://careers.acme.test/en/sites/Acme',
    system: 'ORACLE',
    filters: { locations: ['Bengaluru', 'India'], keywords: [] },
    status: 'SCORED',
    error: null,
    jobsFound: 4,
    outsideLocations: 1,
    jobs: [
      scanned(),
      scanned({ id: '102', title: 'Software Engineer - .NET', score: 60 }),
      scanned({
        id: '103',
        title: 'Embedded Firmware Engineer',
        verdict: 'NOT_A_FIT',
        score: null,
        requirements: [],
        reason: 'An embedded or firmware role, far from your own work.',
      }),
    ],
    chosenIds: [],
    pack: null,
    runId: 'run-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
}

describe('Company scan', () => {
  it('starts a scan from a pasted link with places and keywords, and nothing else', async () => {
    const user = userEvent.setup();
    const { callsTo } = renderHunt(<CompanyScanPage />, {
      list_company_scans: () => [],
      start_company_scan: () => ({ run: null, queued: null, position: 0 }),
    });
    await user.type(
      screen.getByRole('textbox', { name: /careers page link/i }),
      'https://careers.honeywell.com/en/sites/Honeywell',
    );
    await user.type(screen.getByRole('textbox', { name: 'Keywords' }), '.NET{Enter}');
    await user.click(screen.getByRole('button', { name: 'Scan' }));
    await waitFor(() => expect(callsTo('start_company_scan')).toHaveLength(1));
    expect(callsTo('start_company_scan')[0]).toEqual({
      scan: {
        url: 'https://careers.honeywell.com/en/sites/Honeywell',
        company: '',
        locations: [],
        keywords: ['.NET'],
      },
    });
    // A scan never applies or approves anything.
    for (const c of ['approve_application', 'apply_application', 'apply_from_link'] as const) {
      expect(callsTo(c)).toHaveLength(0);
    }
  });

  it('shows fits sorted with their match, pulls, gaps and requirements, and the not-a-fit reasons', async () => {
    const user = userEvent.setup();
    renderHunt(<CompanyScanPage scanId="scan-1" />, {
      list_company_scans: () => [scan()],
      get_company_scan: () => scan(),
    });
    const card = await screen.findByRole('article', { name: 'Senior Software Engineer - Node.js' });
    expect(card).toHaveTextContent('Job ID 101');
    expect(card).toHaveTextContent('Five years of full stack work');
    expect(card).toHaveTextContent('No .NET in the profile');
    expect(card).toHaveTextContent('.NET Web API');
    await user.click(within(card).getByRole('button', { name: /show the 2 requirements/i }));
    expect(card).toHaveTextContent('Met');
    expect(card).toHaveTextContent('Partly');
    expect(screen.getByText('Not a fit (1)')).toBeInTheDocument();
    expect(
      screen.getByText('An embedded or firmware role, far from your own work.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Company scan never applies/)).toBeInTheDocument();
  });

  it('saves the chosen jobs, then makes a pack with one shared resume', async () => {
    const user = userEvent.setup();
    let current = scan();
    const { callsTo } = renderHunt(<CompanyScanPage scanId="scan-1" />, {
      list_company_scans: () => [current],
      get_company_scan: () => current,
      choose_company_scan_jobs: ({ jobIds }) => {
        current = { ...current, chosenIds: jobIds };
        return current;
      },
      make_referral_pack: () => ({ run: null, queued: null, position: 0 }),
    });
    await user.click(await screen.findByRole('checkbox', { name: /refer me: senior software/i }));
    await user.click(
      screen.getByRole('checkbox', { name: /refer me: software engineer - \.net/i }),
    );
    await user.click(screen.getByRole('button', { name: 'Save my choice (2)' }));
    await waitFor(() =>
      expect(callsTo('choose_company_scan_jobs')).toEqual([
        { id: 'scan-1', jobIds: ['101', '102'] },
      ]),
    );
    await user.type(await screen.findByRole('textbox', { name: /friend's first name/i }), 'Asha');
    await user.click(screen.getByRole('button', { name: 'Make referral pack' }));
    await waitFor(() =>
      expect(callsTo('make_referral_pack')).toEqual([
        { id: 'scan-1', perJob: false, friendName: 'Asha' },
      ]),
    );
  });

  it('shows the pack: an editable note, the resume and gaps mapped to Learn plugins', async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    const ready = scan({
      status: 'READY',
      chosenIds: ['101'],
      pack: {
        note: 'Hi Asha,\n\nJob ID 101',
        friendName: 'Asha',
        perJob: false,
        resumes: [
          {
            resumeId: 'r1',
            jobIds: ['101'],
            label: 'Senior Software Engineer - Node.js',
            pdfPath: 'C:/r.pdf',
            docxPath: null,
          },
        ],
        gaps: [
          {
            gap: '.NET Web API',
            pluginId: 'dotnet',
            pluginTitle: '.NET',
            available: false,
            jobs: 1,
            text: 'Brush up: .NET Web API → open the .NET plugin when available',
          },
          {
            gap: 'SQL Server',
            pluginId: 'sql',
            pluginTitle: 'SQL (PostgreSQL)',
            available: true,
            jobs: 1,
            text: 'Brush up: SQL Server → open the SQL (PostgreSQL) plugin',
          },
        ],
        problems: [],
        createdAt: NOW,
      },
    });
    const { callsTo } = renderHunt(
      <CompanyScanPage scanId="scan-1" onOpenPlugin={(id) => opened.push(id)} />,
      {
        list_company_scans: () => [ready],
        get_company_scan: () => ready,
        save_referral_note: ({ note }) => ({ ...ready, pack: { ...ready.pack!, note } }),
      },
    );
    const note = await screen.findByRole('textbox', { name: /note for your friend/i });
    expect(note).toHaveValue('Hi Asha,\n\nJob ID 101');
    expect(
      screen.getByText('Brush up: .NET Web API → open the .NET plugin when available'),
    ).toBeInTheDocument();
    // Only a plugin that is in Learn can be opened.
    const openButtons = screen.getAllByRole('button', { name: 'Open' });
    expect(openButtons).toHaveLength(1);
    await user.click(openButtons[0]!);
    expect(opened).toEqual(['sql']);
    await user.type(note, ' thanks');
    await user.click(screen.getByRole('button', { name: 'Save the note' }));
    await waitFor(() => expect(callsTo('save_referral_note')).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'PDF' })).toBeInTheDocument();
  });
});
