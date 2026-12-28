import AppName from "./AppName";

// Exercise 22
// TODO: show "Key loaded: yes" (or "no") from hasSecretKey() in ./secret.
//       Never render the key itself.

export default function EnvPage() {
  return (
    <div>
      <h1>Exercise 22: environment variables</h1>
      <p>App name: <AppName /></p>
      <p data-testid="key-status">Key loaded: TODO</p>
    </div>
  );
}
