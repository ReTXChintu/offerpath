import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProductCard } from './src/ProductCard';

const phone = { id: 'p1', name: 'Phone case', price: 1299, stock: 5 };

describe('ProductCard', () => {
  it('shows the product name as a heading', () => {
    render(<ProductCard product={phone} onAdd={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Phone case' })).toBeInTheDocument();
  });

  // TODO: it('shows the price as ₹1,299.00', ...)            -> screen.getByText(...)
  // TODO: it('calls onAdd with the product id when the user clicks "Add to cart"', ...)
  //         const user = userEvent.setup(); const onAdd = vi.fn(); ... await user.click(...)
  // TODO: it('shows "Out of stock" and disables the button when stock is 0', ...)
  //         expect(button).toBeDisabled()
});
