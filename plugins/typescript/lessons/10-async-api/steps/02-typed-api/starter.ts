type ApiUser = { id: number; full_name: string; is_active: boolean };
type User = { id: number; name: string; active: boolean };
type FetchJson = <T>(url: string) => Promise<T>;

async function getActiveUsers(fetchJson: any) {
  const body = await fetchJson('/api/users');
  return body.data
    .filter((u: any) => u.active)
    .map((u: any) => ({ id: u.id, name: u.name, active: u.active }));
}
