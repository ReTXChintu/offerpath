import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SignupForm } from './src/SignupForm';

function setup() {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<SignupForm onSubmit={onSubmit} />);
  async function fill(email: string, password: string) {
    if (email) await user.type(screen.getByLabelText('Email'), email);
    if (password) await user.type(screen.getByLabelText('Password'), password);
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
  }
  return { onSubmit, fill };
}

describe('SignupForm', () => {
  it('sends email and password when both are valid', async () => {
    const { onSubmit, fill } = setup();
    await fill('asha@example.com', 'secret123');

    expect(onSubmit).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'secret123' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows "Enter a valid email" and does not submit when the email is wrong', async () => {
    const { onSubmit, fill } = setup();
    await fill('asha', 'secret123');

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the password error for a 7-character password', async () => {
    const { onSubmit, fill } = setup();
    await fill('asha@example.com', '1234567');

    expect(screen.getByRole('alert')).toHaveTextContent('Password must be at least 8 characters');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('accepts a password of exactly 8 characters', async () => {
    const { onSubmit, fill } = setup();
    await fill('asha@example.com', '12345678');

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
