type ApiUser = { id: number; full_name: string; is_active: boolean };
type User = { id: number; name: string; active: boolean };
type FetchJson = <T>(url: string) => Promise<T>;

async function getActiveUsers(fetchJson: FetchJson): Promise<User[]> {
  const body = await fetchJson<{ data: ApiUser[] }>('/api/users');
  return body.data
    .filter((u) => u.is_active)
    .map((u) => ({ id: u.id, name: u.full_name, active: u.is_active }));
}
