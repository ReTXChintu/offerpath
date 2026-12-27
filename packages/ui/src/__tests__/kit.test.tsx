import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  CardList,
  CommandPalette,
  CorrectionRows,
  MatchChip,
  ScoreChip,
  SettingsLayout,
  StepPlayer,
  SurfaceNotice,
  Toaster,
  scoreLevel,
  toast,
} from '../index';

describe('score chips', () => {
  it('pair a number with a word, never colour alone', () => {
    render(
      <>
        <ScoreChip score={9} />
        <ScoreChip score={6} />
        <ScoreChip score={3} />
        <MatchChip value={86} />
      </>,
    );
    expect(screen.getByText('9/10').parentElement).toHaveTextContent('9/10Strong');
    expect(screen.getByText('6/10').parentElement).toHaveTextContent('Almost');
    expect(screen.getByText('3/10').parentElement).toHaveTextContent('Missed');
    expect(screen.getByTitle('Match 86 of 100')).toHaveTextContent('86match');
    expect(scoreLevel(80, 100)).toBe('strong');
    expect(scoreLevel(49, 100)).toBe('missed');
  });

  it('correction rows mark each line and show the better one', () => {
    render(
      <CorrectionRows
        rows={[
          { verdict: 'good', text: 'I used Redis.', note: 'Clear.' },
          {
            verdict: 'better',
            text: 'It was very fast',
            fix: 'p95 went to 180 ms.',
            note: 'A number.',
          },
        ]}
      />,
    );
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByRole('img', { name: 'Good line' })).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('img', { name: 'Can be better' })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('p95 went to 180 ms.');
  });
});

describe('CardList', () => {
  const jobs = [
    { id: 'a', title: 'Razorpay' },
    { id: 'b', title: 'Juspay' },
  ];

  it('moves with J/K and runs the selected card’s action by its letter', async () => {
    const approve = vi.fn();
    const user = userEvent.setup();
    render(
      <CardList
        label="Review queue"
        items={jobs}
        getKey={(j) => j.id}
        renderItem={(j) => j.title}
        actions={[{ key: 'a', label: 'Approve', variant: 'primary', run: approve }]}
      />,
    );
    const list = screen.getByRole('listbox', { name: 'Review queue' });
    expect(screen.getByRole('option', { name: /Razorpay/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    list.focus();
    await user.keyboard('j');
    expect(screen.getByRole('option', { name: /Juspay/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('a');
    expect(approve).toHaveBeenCalledWith(jobs[1]);
    await user.keyboard('k');
    expect(screen.getByRole('option', { name: /Razorpay/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('runs one action at a time: a second press waits for the first to finish', async () => {
    let finish: () => void = () => undefined;
    const approve = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const reject = vi.fn();
    const user = userEvent.setup();
    render(
      <CardList
        label="Review queue"
        items={jobs}
        getKey={(j) => j.id}
        renderItem={(j) => j.title}
        global
        actions={[
          { key: 'a', label: 'Approve', run: approve },
          { key: 'r', label: 'Reject', run: reject },
        ]}
      />,
    );
    await user.keyboard('a');
    await user.keyboard('a');
    await user.keyboard('r');
    expect(approve).toHaveBeenCalledTimes(1);
    expect(reject).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Reject/ })).toBeDisabled();
    await act(async () => finish());
    await user.keyboard('r');
    expect(reject).toHaveBeenCalledTimes(1);
  });

  it('ignores letters typed into a field', async () => {
    const approve = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="Note" />
        <CardList
          label="Review queue"
          items={jobs}
          getKey={(j) => j.id}
          renderItem={(j) => j.title}
          global
          actions={[{ key: 'a', label: 'Approve', run: approve }]}
        />
      </>,
    );
    await user.type(screen.getByLabelText('Note'), 'aaa');
    expect(approve).not.toHaveBeenCalled();
  });
});

describe('StepPlayer', () => {
  function Day() {
    const [current, setCurrent] = useState(0);
    const [done, setDone] = useState<string[]>([]);
    const steps = [
      { id: 'needs', title: 'Needs you', content: <p>2 approvals</p> },
      { id: 'review', title: 'Review', content: <p>6 cards</p> },
    ];
    return (
      <StepPlayer
        steps={steps}
        current={current}
        done={done}
        onNext={() => {
          setDone((d) => [...d, steps[current]!.id]);
          setCurrent((c) => c + 1);
        }}
        onSkip={() => setCurrent((c) => c + 1)}
        finished={<p>Day done</p>}
      />
    );
  }

  it('plays the steps in order, with Next, Skip and a finish', async () => {
    const user = userEvent.setup();
    render(<Day />);
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument();
    expect(screen.getByText('2 approvals')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Day done')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Steps' })).toHaveTextContent('(done)');
  });
});

describe('SettingsLayout', () => {
  const sections = [
    { id: 'appearance', title: 'Appearance', content: <p>Theme</p> },
    {
      id: 'hunt',
      title: 'Hunt and auto-apply',
      keywords: 'daily cap threshold',
      desktopOnly: true,
      content: <p>Auto-apply on</p>,
    },
    { id: 'ai', title: 'AI', aliases: ['models'], content: <p>Claude</p> },
  ];

  it('shows every section on one page, marks desktop-only ones, and filters by search', async () => {
    const user = userEvent.setup();
    render(<SettingsLayout sections={sections} />);
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'AI' })).toBeInTheDocument();
    const hunt = screen.getByRole('region', { name: 'Hunt and auto-apply' });
    expect(within(hunt).getByText('Desktop only')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox'), 'daily cap');
    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hunt and auto-apply' })).toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'nothing like this');
    expect(screen.getByRole('status')).toHaveTextContent('No setting matches');
  });

  it('opens at the section an old tab link names', () => {
    render(<SettingsLayout sections={sections} initialSection="models" />);
    expect(screen.getByRole('link', { name: 'AI' })).toHaveAttribute('aria-current', 'true');
  });
});

describe('surfaces, toasts and the palette', () => {
  it('says plainly where a feature runs', () => {
    render(
      <>
        <SurfaceNotice kind="desktop" />
        <SurfaceNotice kind="https" />
      </>,
    );
    expect(screen.getByText('Open in the desktop app')).toBeInTheDocument();
    expect(screen.getByText('Needs HTTPS')).toBeInTheDocument();
  });

  it('a toast can carry one action', async () => {
    const undo = vi.fn();
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => {
      toast.show({
        type: 'success',
        title: 'Applied to Razorpay',
        action: { label: 'Undo', onClick: undo },
      });
    });
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalled();
    act(() => toast.clear());
  });

  it('the palette groups results and runs one with Enter', async () => {
    const go = vi.fn();
    const mock = vi.fn();
    const user = userEvent.setup();
    render(
      <CommandPalette
        open
        onOpenChange={() => undefined}
        commands={[
          { id: 'go', label: 'Gravity interview workspace', group: 'Go to', onSelect: go },
          {
            id: 'do',
            label: 'Start a voice mock for Gravity',
            group: 'Do',
            hint: 'Practice',
            onSelect: mock,
          },
        ]}
      />,
    );
    await user.type(screen.getByRole('combobox'), 'gra');
    expect(screen.getByText('Go to')).toBeInTheDocument();
    expect(screen.getByText('Do')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(mock).toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });
});
