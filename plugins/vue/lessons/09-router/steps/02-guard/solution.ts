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

  router.beforeEach((to) => {
    const session = useSession();
    if (to.meta.requiresAuth && !session.user)
      return { path: '/login', query: { back: to.fullPath } };
    if (to.path === '/login' && session.user) return { path: '/' };
  });

  return router;
}

/** Called when the login has worked. */
export function afterLogin(router: Router) {
  const { back } = router.currentRoute.value.query;
  const own = typeof back === 'string' && /^\/(?![/\\])/.test(back);
  return router.push(own ? back : '/');
}
