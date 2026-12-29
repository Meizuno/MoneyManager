// Under /demo, a navigation to an app page lands on its /demo twin. Named
// 00 to run before the sign-in check (auth.global), which would otherwise
// send it to /login first. See app/utils/demo.ts.
export default defineNuxtRouteMiddleware((to, from) => {
  const place = demoRedirect(useRouter(), to, from);
  if (place) return navigateTo(place, { replace: true });
});
