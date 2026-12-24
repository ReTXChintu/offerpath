import { useRef } from 'react';

export default function QuickSearch({ onSearch }) {
  return (
    <form>
      <input aria-label="Search" defaultValue="" />
      <button type="submit">Search</button>
    </form>
  );
}
