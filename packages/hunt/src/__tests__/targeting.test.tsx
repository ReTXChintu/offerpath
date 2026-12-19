import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { TargetingEditor } from '../components/TargetingEditor';
import { describeTarget } from '../logic';
import type { JobTarget, TargetingSettings } from '../types';
import { renderHunt } from './harness';

const BASE: TargetingSettings = {
  enabled: false,
  homeCountry: 'India',
  workRights: ['India'],
  home: true,
  remoteAbroad: true,
  remoteRegions: ['United States'],
  remoteExpectedPayUsd: null,
  relocation: true,
  relocationCountries: [
    {
      country: 'Germany',
      enabled: true,
      minimumPay: 48109,
      currency: 'EUR',
      period: 'YEAR',
      expectedPay: null,
    },
  ],
  shares: { remoteAbroad: 40, relocation: 35, home: 25 },
};

function renderEditor(start: TargetingSettings) {
  let current = start;
  function Host() {
    const [value, setValue] = useState(start);
    current = value;
    return <TargetingEditor value={value} onChange={setValue} />;
  }
  renderHunt(<Host />);
  return () => current;
}

describe('TargetingEditor', () => {
  it('shows only the main switch until looking abroad is on', async () => {
    const value = renderEditor(BASE);
    expect(screen.queryByText('Relocation with a sponsored visa')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: /look for work abroad/i }));
    expect(value().enabled).toBe(true);
    expect(screen.getByText('Relocation with a sponsored visa')).toBeInTheDocument();
  });

  it('edits a country, and an empty expected pay means "ask me"', async () => {
    const value = renderEditor({ ...BASE, enabled: true });
    const pay = screen.getByLabelText('Pay you expect, Germany');
    await userEvent.type(pay, '60000');
    await userEvent.selectOptions(screen.getByLabelText('Pay period, Germany'), 'MONTH');
    expect(value().relocationCountries[0]).toMatchObject({ expectedPay: 60000, period: 'MONTH' });
    await userEvent.clear(pay);
    await waitFor(() => expect(value().relocationCountries[0]?.expectedPay).toBeNull());
  });

  it('adds and removes countries', async () => {
    const value = renderEditor({ ...BASE, enabled: true });
    await userEvent.click(screen.getByRole('button', { name: 'Add a country' }));
    const rows = screen.getAllByLabelText('Country');
    await userEvent.type(rows[1]!, 'Sweden');
    expect(value().relocationCountries.map((c) => c.country)).toEqual(['Germany', 'Sweden']);
    await userEvent.click(within(document.body).getByRole('button', { name: 'Remove Germany' }));
    expect(value().relocationCountries.map((c) => c.country)).toEqual(['Sweden']);
  });
});

describe('describeTarget', () => {
  const target: JobTarget = {
    group: 'RELOCATION',
    country: 'Germany',
    decision: 'GO',
    reason: 'Offers visa sponsorship for Germany.',
    sponsorship: 'OFFERED',
    sponsorRegister: null,
    evidence: '',
  };
  it('names the group, the country and the reason', () => {
    expect(describeTarget(target)).toBe(
      'Relocation, Germany. Offers visa sponsorship for Germany.',
    );
    expect(describeTarget({ ...target, group: 'HOME', country: 'India', reason: '' })).toBe(
      'At home, India.',
    );
    expect(describeTarget({ ...target, group: null, country: '', reason: '' })).toBe(
      'Country not clear.',
    );
  });
});
