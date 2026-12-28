// Protected by proxy.ts (Exercise 27 TODO). Without the cookie role=admin
// you should be redirected to /exercises/27-final/login.
export default function AdminPage() {
  return (
    <div>
      <h1>Admin area</h1>
      <p data-testid="admin-secret">Only admins can see this.</p>
    </div>
  );
}
