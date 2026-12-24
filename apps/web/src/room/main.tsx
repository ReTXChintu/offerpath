import '@offerpath/ui/styles.css';
import '@offerpath/learn/styles.css';

import { createFetchClient, GuestRoom, tokenFromHash } from '@offerpath/learn';
import { UiProvider } from '@offerpath/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { guestApiBase } from './config';

/**
 * The friend's join page for a practice room (docs/practice-room.md): its
 * own small entry, apart from the web app, served from the HTTPS address
 * the room link points at. No account: the link's token (in the fragment,
 * never sent to a server) is the only credential.
 */
const base = guestApiBase();
const client = createFetchClient({ baseUrl: base, getToken: () => null });

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from room.html');

createRoot(root).render(
  <StrictMode>
    <UiProvider>
      <GuestRoom
        request={(path, options) => client.request(path, options)}
        apiOrigin={new URL(base, window.location.href).origin}
        token={tokenFromHash(window.location.hash)}
      />
    </UiProvider>
  </StrictMode>,
);
