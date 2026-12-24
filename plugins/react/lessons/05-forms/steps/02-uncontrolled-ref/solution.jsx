import { useRef } from 'react';

export default function QuickSearch({ onSearch }) {
  const inputRef = useRef(null);

  function handleSubmit(e) {
    e.preventDefault();
    const input = inputRef.current;
    onSearch(input.value.trim());
    input.value = '';
    input.focus();
  }

  return (
    <form onSubmit={handleSubmit}>
      <input aria-label="Search" defaultValue="" ref={inputRef} />
      <button type="submit">Search</button>
    </form>
  );
}
