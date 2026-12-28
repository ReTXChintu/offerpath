import Collapsible from "./Collapsible";
import ServerFacts from "./ServerFacts";

// Exercise 5: do NOT change this file.
// A Server Component (ServerFacts) is passed as children into a Client Component.
export default function CompositionPage() {
  return (
    <div>
      <h1>Exercise 5: the children pattern</h1>
      <Collapsible title="Server facts (click to toggle)">
        <ServerFacts />
      </Collapsible>
    </div>
  );
}
