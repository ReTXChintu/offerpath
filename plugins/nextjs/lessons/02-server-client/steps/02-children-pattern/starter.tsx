// ==== file: app/exercises/05-composition/Collapsible.tsx ====
// Exercise 5
// TODO: a button with the title that opens and closes the box (open at first),
// and, while open, the children inside <div data-testid="collapsible-body">.

export default function Collapsible(props: { title: string; children?: React.ReactNode }) {
  return <button>{props.title}</button>;
}
