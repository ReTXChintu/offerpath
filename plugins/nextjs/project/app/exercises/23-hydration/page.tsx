import { Clock, Lucky } from "./Widgets";

export default function HydrationPage() {
  return (
    <div>
      <h1>Exercise 23: hydration errors</h1>
      <p>Open the browser console. Fix the widgets in Widgets.tsx.</p>
      <p>Time: <Clock /></p>
      <p>Lucky number: <Lucky /></p>
    </div>
  );
}
