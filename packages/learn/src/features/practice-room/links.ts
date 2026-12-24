/**
 * The join link is shown once, when it's made: the API keeps only its hash.
 * This window keeps it for the room's page (session storage: gone when the
 * window closes). Elsewhere, "New link" makes another.
 */
const key = (roomId: string) => `offerpath.practiceRoom.link.${roomId}`;

export function rememberLink(roomId: string, link: string): void {
  try {
    sessionStorage.setItem(key(roomId), link);
  } catch {
    // Storage blocked: the page offers "New link" instead.
  }
}

export function recallLink(roomId: string): string | null {
  try {
    return sessionStorage.getItem(key(roomId));
  } catch {
    return null;
  }
}
