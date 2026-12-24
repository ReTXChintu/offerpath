export function heavy(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s = (s + i * i) % 1000003;
  return s;
}

export async function heavyAsync(n) {
  return heavy(n);
}
