export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) return;
  if (to.path === "/login" || isDemoPath(to.path)) return;
  const { user } = useAuth();
  if (!user.value) return navigateTo("/login");
});
