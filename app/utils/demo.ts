// The app's own router type (Nuxt's vue-router, not whichever copy a bare
// "vue-router" import finds).
type Router = ReturnType<typeof useRouter>;

// The demo ledger lives under /demo: the same pages, showing the shared
// demo account (server/utils/demo.ts) instead of your own.
export const DEMO_PREFIX = "/demo";
// The header that asks the API for the demo account (server: DEMO_HEADER).
export const DEMO_HEADER = "x-money-demo";

export const isDemoPath = (path: string) => path === DEMO_PREFIX || path.startsWith(`${DEMO_PREFIX}/`);

// The /demo twin of an app path, or null when it has none (/login).
export function demoTwin(router: Router, path: string): string | null {
  const candidate = path === "/" ? DEMO_PREFIX : `${DEMO_PREFIX}${path}`;
  return router.getRoutes().some(r => r.path === candidate) ? candidate : null;
}

type Place = { path: string, query?: import("vue-router").LocationQuery, hash?: string };

/**
 * Where a navigation from `from` to `to` should land instead, or undefined.
 * From a page under /demo, a page written for the app goes to its /demo
 * twin — push, replace, navigateTo, and a query-only change on an alias,
 * which the router resolves by name back to the original. Run by
 * middleware/00.demo.global.ts, ahead of the sign-in check.
 */
export function demoRedirect(router: Router, to: Place, from: Place) {
  if (!isDemoPath(from.path) || isDemoPath(to.path)) return undefined;
  const path = demoTwin(router, to.path);
  return path ? { path, query: to.query, hash: to.hash } : undefined;
}

/**
 * Links: router.resolve, which every NuxtLink renders its href with, gives
 * the /demo twin while the current page is under /demo, so the address is
 * right even opened in a new tab. Together with demoRedirect this is the
 * one place that knows about the prefix: pages and components link to
 * "/transactions" as usual. Going into the demo or out of it on purpose is
 * a full page load (a plain href), which also leaves nothing of the other
 * ledger in memory.
 */
export function keepInDemo(router: Router) {
  const resolve = router.resolve.bind(router);
  router.resolve = ((to: Parameters<Router["resolve"]>[0], current?: Parameters<Router["resolve"]>[1]) => {
    const resolved = resolve(to, current);
    if (!isDemoPath((current ?? router.currentRoute.value).path) || isDemoPath(resolved.path)) return resolved;
    const path = demoTwin(router, resolved.path);
    return path ? resolve({ path, query: resolved.query, hash: resolved.hash }) : resolved;
  }) as Router["resolve"];
}
