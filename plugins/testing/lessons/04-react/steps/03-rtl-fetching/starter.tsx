import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UserList } from './src/UserList';

// Builds a fake fetch Response, like the server would send.
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UserList', () => {
  it('shows "Loading…" first', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    render(<UserList />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  // TODO: it('shows every user after loading', ...)
  //   - stub fetch to resolve jsonResponse([{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }])
  //   - await screen.findByText('Asha') ... and Ravi
  //   - expect(fetch).toHaveBeenCalledWith('/api/users')
  // TODO: it('shows an error when the server answers 500', ...)  -> findByRole('alert')
});
