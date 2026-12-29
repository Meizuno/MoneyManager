import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Prisma's client engine (prisma/schema.prisma) reads its query compiler,
// a .wasm next to the generated client, at runtime. Nitro's file tracing
// can't see that read, so the file is named for it below. The generated
// client sits beside @prisma/client (inside pnpm's store, not at the root).
const prismaQueryCompiler = join(
  dirname(createRequire(import.meta.url).resolve("@prisma/client/package.json")),
  "..", "..", ".prisma", "client", "query_compiler_bg.wasm",
);

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },

  app: {
    head: {
      // The tab icon is the header's mark, as is the home-screen one. The
      // PNG is for Safari, which shows no SVG on a tab; everybody else takes
      // the SVG listed after it. ?v= changes with the drawing: browsers keep
      // a favicon long past any cache header.
      link: [
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png?v=2" },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=2" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      ],
      meta: [
        // viewport-fit=cover lets the bottom tab bar pad itself clear of
        // the iPhone home indicator (env(safe-area-inset-bottom)).
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "default" },
        { name: "apple-mobile-web-app-title", content: "Money Manager" },
        { name: "theme-color", content: "#0e7490" },
      ],
    },
  },

  modules: ["@nuxt/ui", "@nuxtjs/i18n", "@nuxt/eslint"],
  css: ["~/assets/css/main.css"],

  // The fonts are in the app (assets/css/fonts.css), so Nuxt UI's @nuxt/fonts
  // has nothing to fetch: off, rather than a second set of the same faces.
  ui: { fonts: false },

  i18n: {
    defaultLocale: "en",
    locales: [
      { code: "en", language: "en-US", name: "English", file: "en.json" },
    ],
    langDir: "locales",
    strategy: "no_prefix",
    experimental: {
      // The app asks for its messages (/_i18n/<build hash>/en/messages.json)
      // before it starts, on every open, and they came with max-age=10: a
      // round trip each time. Their address changes with every build, so
      // what is at one never does — kept a year, the request after the first
      // is answered by the browser. (`preload`, which puts them in the page,
      // only made the page heavier: 10.2 still fetches them.)
      httpCacheDuration: 60 * 60 * 24 * 365,
    },
  },
  runtimeConfig: {
    // Signing in is the app's own, with Google (server/api/auth/google/). The
    // key the session cookie is signed with: NUXT_AUTH_SECRET,
    // at least 32 characters; the server refuses to start without it.
    authSecret: "",
    // How long a session lasts, in days: NUXT_SESSION_DAYS.
    sessionDays: 30,
    // Who may sign in: NUXT_ALLOWED_EMAILS, addresses separated by commas or
    // spaces. Nobody when empty.
    allowedEmails: "",
    // The app's public address, e.g. https://money.meizuno.com, which Google's
    // redirect is built on. Empty → the request's own (development).
    publicUrl: "",
    // The app's own Google OAuth client; signing in is off without it.
    // Its redirect URI: <publicUrl>/api/auth/google/callback.
    googleClientId: "",
    googleClientSecret: "",
    // Prometheus metrics (request durations by route, process CPU and
    // memory) on a port of their own, apart from the app's so nothing routes
    // to it: NUXT_METRICS_PORT, e.g. 9000. 0 → off.
    metricsPort: 0,
    // Pyroscope server the app pushes CPU and memory profiles to:
    // NUXT_PYROSCOPE_SERVER_ADDRESS, e.g. http://pyroscope:4040. Empty → off.
    pyroscopeServerAddress: "",
    // The zone recurring transactions keep their dates in — what "today"
    // is when one comes due: NUXT_TIMEZONE, an IANA name.
    timezone: "Europe/Prague",
    // The demo ledger at /demo, which fills itself with generated activity
    // and is rebuilt nightly (server/plugins/demo.ts): NUXT_DEMO=false
    // turns the generator off.
    demo: true,
  },

  // Auto-import server-side use-case functions from server/services
  // alongside the default server/utils. Keeps "services/" expressive
  // as the layer name while preserving the same auto-import ergonomics
  // every other server module enjoys.
  nitro: {
    imports: {
      dirs: ["server/services"],
    },
    externals: {
      traceInclude: [prismaQueryCompiler],
    },
  },
});
