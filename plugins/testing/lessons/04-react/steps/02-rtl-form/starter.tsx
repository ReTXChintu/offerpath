import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SignupForm } from './src/SignupForm';

describe('SignupForm', () => {
  it('sends email and password when both are valid', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<SignupForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(onSubmit).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'secret123' });
  });

  // TODO: it('shows "Enter a valid email" and does not submit when the email is wrong', ...)
  // TODO: it('shows the password error for a 7-character password', ...)   <- boundary!
  // TODO: it('accepts a password of exactly 8 characters', ...)
});
