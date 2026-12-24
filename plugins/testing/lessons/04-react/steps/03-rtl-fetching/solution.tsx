import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitForElementToBeRemoved } from '@testing-library/react';
import { UserList } from './src/UserList';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UserList', () => {
  it('shows "Loading…" first, then every user', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        { id: 1, name: 'Asha' },
        { id: 2, name: 'Ravi' },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<UserList />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();

    expect(await screen.findByText('Asha')).toBeInTheDocument();
    expect(screen.getByText('Ravi')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/users');
  });

  it('shows an error when the server answers 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message: 'boom' }, 500)));

    render(<UserList />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load users');
  });

  it('shows an error when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    render(<UserList />);
    await waitForElementToBeRemoved(() => screen.queryByText('Loading…'));

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load users');
  });
});
