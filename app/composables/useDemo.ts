// Whether the page shows the demo ledger, and whether it may be changed
// here (only signed in — the server checks the allowed list). Links need
// nothing: the router keeps them in the demo (keepInDemo). `enter` and
// `leave` are plain addresses, for a full page load across the boundary.
export const useDemo = () => {
  const route = useRoute();
  const { loggedIn } = useAuth();
  const { baseURL } = useRuntimeConfig().app;
  const demo = computed(() => isDemoPath(route.path));
  const readOnly = computed(() => demo.value && !loggedIn.value);
  return { demo, readOnly, enter: `${baseURL}demo`, leave: baseURL };
};
