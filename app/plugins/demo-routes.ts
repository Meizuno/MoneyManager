// Under /demo every link and navigation stays in the demo: app/utils/demo.ts.
export default defineNuxtPlugin({
  name: "demo-routes",
  setup() {
    keepInDemo(useRouter());
  },
});
