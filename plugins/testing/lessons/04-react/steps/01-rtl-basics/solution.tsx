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

  it('shows the price as ₹1,299.00', () => {
    render(<ProductCard product={phone} onAdd={() => {}} />);
    expect(screen.getByText('₹1,299.00')).toBeInTheDocument();
  });

  it('calls onAdd with the product id when the user clicks "Add to cart"', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductCard product={phone} onAdd={onAdd} />);

    await user.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith('p1');
  });

  it('does not show "Out of stock" when there is stock', () => {
    render(<ProductCard product={phone} onAdd={() => {}} />);
    expect(screen.queryByText('Out of stock')).not.toBeInTheDocument();
  });

  it('shows "Out of stock" and disables the button when stock is 0', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<ProductCard product={{ ...phone, stock: 0 }} onAdd={onAdd} />);

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Add to cart' });
    expect(button).toBeDisabled();

    await user.click(button);
    expect(onAdd).not.toHaveBeenCalled();
  });
});
