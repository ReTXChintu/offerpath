import { Button, Field, IconButton, Input, LinesInput, Panel, Select, Switch } from '@offerpath/ui';

import type { RelocationCountry, TargetingSettings } from '../types';
import { InfoBanner } from './common';

const toNumber = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

/**
 * Where the candidate wants to work: home, remote for companies abroad, or
 * relocation with a sponsored visa, and how applications are split between
 * them.
 */
export function TargetingEditor({
  value,
  onChange,
}: {
  value: TargetingSettings;
  onChange: (next: TargetingSettings) => void;
}) {
  const set = (patch: Partial<TargetingSettings>) => onChange({ ...value, ...patch });
  const setCountry = (i: number, patch: Partial<RelocationCountry>) =>
    set({
      relocationCountries: value.relocationCountries.map((c, j) =>
        j === i ? { ...c, ...patch } : c,
      ),
    });
  const share = (key: keyof TargetingSettings['shares'], label: string) => (
    <Field label={label}>
      <Input
        type="number"
        min={0}
        max={100}
        value={value.shares[key]}
        onChange={(e) =>
          set({
            shares: {
              ...value.shares,
              [key]: Math.min(100, Math.max(0, toNumber(e.target.value) ?? 0)),
            },
          })
        }
      />
    </Field>
  );

  return (
    <div className="col g4">
      <Panel title="Where to work">
        <Switch checked={value.enabled} onCheckedChange={(enabled) => set({ enabled })}>
          Look for work abroad too
        </Switch>
        <p className="t-small text-muted" style={{ margin: '8px 0 0' }}>
          Off, hunts use only the preferred locations in your profile. On, every job is checked for
          who it accepts, and your saved answers about visas and pay are used only for jobs in the
          country they are true in.
        </p>
        {value.enabled ? (
          <>
            <div className="grid grid-halves g4 mt6">
              <Field label="Country you live in">
                <Input
                  value={value.homeCountry}
                  onChange={(e) => set({ homeCountry: e.target.value })}
                />
              </Field>
              <Field
                label="Countries you may work in without a sponsored visa"
                hint="Forms asking about your right to work are answered from this list, so keep it exact."
              >
                <LinesInput
                  rows={2}
                  value={value.workRights}
                  placeholder="One per line"
                  onChange={(workRights) => set({ workRights })}
                />
              </Field>
            </div>
            <h3 className="t-h4 mt6 mb2">How to split applications (%)</h3>
            <div className="grid grid-3 g4">
              {share('remoteAbroad', 'Remote, companies abroad')}
              {share('relocation', 'Relocation with a visa')}
              {share('home', `Jobs in ${value.homeCountry || 'your country'}`)}
            </div>
          </>
        ) : null}
      </Panel>

      {value.enabled ? (
        <>
          <Panel title="Remote jobs at companies abroad">
            <Switch
              checked={value.remoteAbroad}
              onCheckedChange={(remoteAbroad) => set({ remoteAbroad })}
            >
              Search for remote jobs that accept people in {value.homeCountry || 'your country'}
            </Switch>
            {value.remoteAbroad ? (
              <div className="grid grid-halves g4 mt4">
                <Field label="Where the companies are">
                  <LinesInput
                    rows={4}
                    value={value.remoteRegions}
                    placeholder="One country or region per line"
                    onChange={(remoteRegions) => set({ remoteRegions })}
                  />
                </Field>
                <Field
                  label="Pay you expect for these (USD a year)"
                  hint="Leave it empty to be asked each time a form wants a number."
                >
                  <Input
                    type="number"
                    min={0}
                    value={value.remoteExpectedPayUsd ?? ''}
                    onChange={(e) => set({ remoteExpectedPayUsd: toNumber(e.target.value) })}
                  />
                </Field>
              </div>
            ) : null}
          </Panel>

          <Panel title="Relocation with a sponsored visa">
            <Switch
              checked={value.relocation}
              onCheckedChange={(relocation) => set({ relocation })}
            >
              Search for jobs that could sponsor a visa
            </Switch>
            {value.relocation ? (
              <div className="col g2 mt4">
                <div className="t-small text-muted">
                  Jobs that pay below the minimum, or say they don&apos;t sponsor, are dropped. UK
                  and Dutch employers are also checked against their government&apos;s public list
                  of sponsors. The minimums change every year: check the official site before you
                  accept an offer. The UK figure is for people under 26 (£54,700 from 26), the Dutch
                  one for people under 30 (€6,168 a month from 30).
                </div>
                <div className="t-caption">
                  For each country: the lowest pay a sponsored visa allows, its currency and period,
                  and the pay you expect (empty = ask you).
                </div>
                {value.relocationCountries.map((c, i) => {
                  const name = c.country || 'this country';
                  return (
                    <div key={i} className="row g2 items-center wrap">
                      <Switch
                        checked={c.enabled}
                        onCheckedChange={(enabled) => setCountry(i, { enabled })}
                        aria-label={`Search ${name}`}
                      />
                      <Input
                        size="sm"
                        className="flex-1"
                        style={{ minWidth: 150 }}
                        aria-label="Country"
                        placeholder="Country"
                        value={c.country}
                        onChange={(e) => setCountry(i, { country: e.target.value })}
                      />
                      <Input
                        size="sm"
                        type="number"
                        min={0}
                        style={{ width: 130 }}
                        aria-label={`Minimum pay for a visa, ${name}`}
                        title="Minimum pay for a visa (0 = don't check)"
                        value={c.minimumPay}
                        onChange={(e) =>
                          setCountry(i, { minimumPay: toNumber(e.target.value) ?? 0 })
                        }
                      />
                      <Input
                        size="sm"
                        style={{ width: 70 }}
                        aria-label={`Currency, ${name}`}
                        placeholder="EUR"
                        value={c.currency}
                        onChange={(e) => setCountry(i, { currency: e.target.value.toUpperCase() })}
                      />
                      <Select
                        size="sm"
                        aria-label={`Pay period, ${name}`}
                        value={c.period}
                        onChange={(e) =>
                          setCountry(i, { period: e.target.value === 'MONTH' ? 'MONTH' : 'YEAR' })
                        }
                      >
                        <option value="YEAR">a year</option>
                        <option value="MONTH">a month</option>
                      </Select>
                      <Input
                        size="sm"
                        type="number"
                        min={0}
                        style={{ width: 150 }}
                        aria-label={`Pay you expect, ${name}`}
                        placeholder="Pay you expect"
                        value={c.expectedPay ?? ''}
                        onChange={(e) => setCountry(i, { expectedPay: toNumber(e.target.value) })}
                      />
                      <IconButton
                        icon="trash"
                        size="sm"
                        variant="danger"
                        label={`Remove ${name}`}
                        onClick={() =>
                          set({
                            relocationCountries: value.relocationCountries.filter(
                              (_, j) => j !== i,
                            ),
                          })
                        }
                      />
                    </div>
                  );
                })}
                <div>
                  <Button
                    size="sm"
                    icon="plus"
                    onClick={() =>
                      set({
                        relocationCountries: [
                          ...value.relocationCountries,
                          {
                            country: '',
                            enabled: true,
                            minimumPay: 0,
                            currency: '',
                            period: 'YEAR',
                            expectedPay: null,
                          },
                        ],
                      })
                    }
                  >
                    Add a country
                  </Button>
                </div>
              </div>
            ) : null}
          </Panel>

          <Panel title={`Jobs in ${value.homeCountry || 'your country'}`}>
            <Switch checked={value.home} onCheckedChange={(home) => set({ home })}>
              Keep searching the preferred locations in your profile
            </Switch>
          </Panel>

          <InfoBanner>
            Auto-apply only sends applications to jobs that clearly accept you. When a posting
            doesn&apos;t say whether it hires from {value.homeCountry || 'your country'} or sponsors
            a visa, the application waits for you.
          </InfoBanner>
        </>
      ) : null}
    </div>
  );
}
