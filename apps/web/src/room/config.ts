/**
 * Where the friend's join page (`/room.html`, docs/practice-room.md) finds
 * the API: `VITE_PRACTICE_ROOM_API_URL` when it is set at build time,
 * otherwise its own origin. The page is served from the HTTPS hostname
 * (`PRACTICE_ROOM_PUBLIC_URL`), where Traefik sends `/api` to the API, so
 * calls and the signalling socket stay on one secure origin with no CORS.
 */
export function guestApiBase(
  env: { VITE_PRACTICE_ROOM_API_URL?: string; DEV?: boolean } = import.meta.env,
  location: Pick<Location, 'origin'> = window.location,
): string {
  const configured = env.VITE_PRACTICE_ROOM_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return `${location.origin}/api/v1`;
}
