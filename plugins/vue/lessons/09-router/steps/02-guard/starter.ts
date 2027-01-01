// ==== file: session.ts ====
import { ref } from 'vue';
import { defineStore } from 'pinia';

export const useSession = defineStore('session', () => {
  const user = ref<string | null>(null);
  return { user };
});

// ==== file: router.ts ====
import { createRouter, type Router, type RouterHistory } from 'vue-router';
import { useSession } from './session';

const page = (title: string) => ({ template: `<h1>${title}</h1><RouterView />` });

export function createAppRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes: [
      { path: '/', component: page('Jobs') },
      { path: '/login', component: page('Login') },
      {
        path: '/settings',
        component: page('Settings'),
        meta: { requiresAuth: true },
        children: [{ path: 'profile', component: page('Profile') }],
      },
    ],
  });

  return router;
}

/** Called when the login has worked. */
export function afterLogin(router: Router) {
  return router.push('/');
}
