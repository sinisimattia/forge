// https://nuxt.com/docs/api/configuration/nuxt-config
import corePackage from '../../libs/core/package.json';

// Every `__FORGE_SCOPE__/core` subpath the application can import, read off core's own
// `exports` map so a subpath core adds is on the list without anyone editing it. The
// `testing` subpaths are left out: they are for specs, which the runner resolves itself,
// and pre-bundling them would drag the conformance suites into the dev server.
const coreApplicationSubpaths = Object.keys(corePackage.exports)
  .filter((subpath) => !subpath.endsWith('/testing'))
  .map((subpath) => subpath.replace(/^\./, '__FORGE_SCOPE__/core'));

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',

  devtools: {
    enabled: true,
  },

  // `@pinia/nuxt` is the auth store's registration, and it is registration by
  // list rather than by import: nothing in `app/` imports pinia's Nuxt plugin,
  // so removing this line leaves every file typechecking and building and only
  // fails at runtime, with "no active Pinia". `app/test/nuxt-config.spec.ts` imports this
  // config and asserts the entry is here, which is the only assertion available
  // for a wiring that has no behaviour outside a running Nuxt.
  //
  // It also registers `app/stores/` for auto-import — the module's default
  // `storesDirs` is `<srcDir>/stores`, and Nuxt 4's srcDir is `app/`.
  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxt/eslint',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
  ],

  hooks: {
    // Nuxt auto-imports every top-level file in `app/types`, and `app/types/index.ts`
    // re-exports its siblings, so each name was found twice and every build printed a
    // "Duplicated imports" warning per name. Nothing relies on those auto-imports: code
    // imports its types from `~/types` by name. So the folder is not scanned at all.
    'imports:dirs': (dirs: string[]) => {
      const kept = dirs.filter((dir) => !dir.replace(/\\/g, '/').endsWith('/app/types'));
      dirs.splice(0, dirs.length, ...kept);
    },
  },

  runtimeConfig: {
    // Server-only base URL for backend calls made during SSR. In the Dockerized dev
    // env (compose.yaml) the browser reaches the backend at `localhost:3000`, but the
    // SSR process runs *inside* the webapp container, where that host is unreachable —
    // compose overrides this with `NUXT_API_BASE_SERVER=http://backend:3000`. Falls
    // back to the public `apiBase` below when unset (e.g. local non-container dev).
    apiBaseServer: '',
    public: {
      // Overridden via `NUXT_PUBLIC_API_BASE` (see .env.example / compose.yaml).
      apiBase: 'http://localhost:3000',
      // The product name rendered as the wordmark by `AppLogo`. It lives in runtimeConfig
      // rather than in the component so a deployment can override it (`NUXT_PUBLIC_APP_NAME`)
      // without a rebuild.
      appName: '__FORGE_TITLE__',
    },
  },

  // The one page that is rendered on the client only.
  //
  // `/mfa/challenge` can be reached with a single-use credential in its query
  // string — the federated sign-in's redirect had no other channel to carry it
  // — and Nuxt writes the request URL, query included, into the payload of every
  // page it renders on the server (`payload.path`), whether or not the page ever
  // reads the parameter. Server-rendered, the token would be in the HTML the
  // response returns and in whatever caches or logs sit in front of it. With
  // `ssr: false` the server answers with an empty shell and the token is read,
  // and taken out of the address bar, by the browser alone.
  //
  // It is also served with `Referrer-Policy: no-referrer`, as a header: a `<meta>`
  // tag the page adds exists only after the shell, its scripts and its styles
  // have been requested, so it cannot cover them.
  // `app/test/nuxt-config.spec.ts` pins both entries; `pages/__tests__/mfa-challenge.spec.ts`
  // says why they matter.
  routeRules: {
    '/mfa/challenge': { ssr: false, headers: { 'referrer-policy': 'no-referrer' } },
  },

  i18n: {
    restructureDir: 'app',
    langDir: 'locales',
    defaultLocale: 'en',
    strategy: 'no_prefix',
    locales: [
      { code: 'en', name: 'English', file: 'en.json' },
    ],
  },

  typescript: {
    strict: true,
    // Nuxt generates its own tsconfigs (.nuxt/tsconfig.*.json) and does not extend
    // ../../tsconfig.base.json, so these three are re-stated here to keep the webapp at
    // the same strictness as apps/backend and libs/core, which do extend it. Without
    // this, an unused local/parameter or an inconsistent return type passes
    // `nx typecheck webapp` while identical code fails in the other two packages.
    tsConfig: {
      compilerOptions: {
        noUnusedLocals: true,
        noUnusedParameters: true,
        noImplicitReturns: true,
      },
    },
  },

  // Atomic Design layers register without a path prefix (AppButton, not
  // AtomsAppButton). All four are registered even though `organisms` currently holds
  // nothing: Nuxt tolerates an empty directory here, and registering it now means an
  // organism can be added without also remembering to edit this list.
  components: [
    { path: '~/components/atoms', pathPrefix: false },
    { path: '~/components/molecules', pathPrefix: false },
    { path: '~/components/organisms', pathPrefix: false },
    { path: '~/components/templates', pathPrefix: false },
  ],

  // `app.scss` holds the @tailwind base/components/utilities directives, so it *is* the
  // Tailwind entry. Declaring it via `cssPath` (rather than `css`) stops the module falling
  // back to its bundled default — which otherwise processes the @tailwind directives a
  // second time and logs "Using default Tailwind CSS file".
  tailwindcss: {
    cssPath: '~/assets/scss/app.scss',
  },

  // Every `<style lang="scss">` block gets the variables and mixins prepended, so a
  // component can use `$font-family-logo` or `@include truncate` without importing them.
  // `@use` is not additive the way the old `@import` was: without this, each block would
  // need its own `@use` line and forgetting one is a build error, not a silent miss.
  //
  // `optimizeDeps.include` is what makes the dev server usable at all. `__FORGE_SCOPE__/core`
  // is CommonJS, and it is a linked workspace package, which Vite does not pre-bundle on
  // its own: it would serve `libs/core/dist/*.js` to the browser untouched, the browser
  // finds no named exports in a CommonJS file, and no page hydrates. Pre-bundled, each
  // subpath still resolves through core's `exports` map into `dist`, as in production;
  // it is converted to ESM on the way, which `nuxt build` does on its own.
  // `@simplewebauthn/browser` is a dependency Vite would otherwise discover mid-session
  // and answer with a full page reload. `app/test/nuxt-config.spec.ts` checks the core
  // list against `libs/core/package.json`.
  //
  // `force` because the pre-bundle cache is keyed on the lockfile and this file, not on
  // `libs/core/dist`: without it a rebuilt core is served from the old bundle, and a
  // symbol core added is `undefined` in the browser. Re-bundling costs seconds per start.
  vite: {
    optimizeDeps: {
      force: true,
      include: [...coreApplicationSubpaths, '@simplewebauthn/browser'],
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData:
            '@use "~/assets/scss/variables" as *; @use "~/assets/scss/mixins" as *;',
        },
      },
    },
  },

  devServer: {
    port: 3001,
  },
});
