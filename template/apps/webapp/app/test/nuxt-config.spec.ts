import { beforeEach, describe, expect, it, vi } from 'vitest';
import corePackageJson from '../../../../libs/core/package.json';

/**
 * The module list `nuxt.config.ts` declares.
 *
 * ## Why a config assertion, when behaviour is always the better thing to pin
 *
 * Because there is no behaviour to pin. `@pinia/nuxt` is registration **by
 * list**: nothing in `app/` imports pinia's Nuxt plugin, so removing that entry
 * leaves every file typechecking, every unit test green — they install pinia
 * themselves — and `nuxt build` succeeding. It fails only in a running
 * application, with "no active Pinia", on every page that reads the auth store,
 * which is every guarded page there is.
 *
 * Given that, the choice is between this assertion and none. It is deliberately
 * the narrow kind: it imports the shipped config and reads the array the
 * application really ships, rather than re-stating a config object in a fixture
 * and comparing that to itself.
 *
 * ## What it does not claim
 *
 * That the module works, that pinia is installed, or that the store is
 * auto-imported. Those are the generated-project gate's and the running app's.
 * This says one thing: the entry has not been removed.
 */

/** The shape this spec reads off the config. Nuxt's own type is much larger. */
interface ConfigShape {
  modules?: string[];
  components?: { path: string }[];
  routeRules?: Record<string, { ssr?: boolean; headers?: Record<string, string> }>;
  vite?: { optimizeDeps?: { include?: string[]; force?: boolean } };
  hooks?: { 'imports:dirs'?: (dirs: string[]) => void };
}

/** The part of `libs/core/package.json` this spec reads. */
interface CorePackageShape {
  exports: Record<string, unknown>;
}

/**
 * `defineNuxtConfig`, declared for the benefit of this program only.
 *
 * Importing `nuxt.config.ts` from a spec pulls it into the app's TypeScript
 * program, where `defineNuxtConfig` is not a name: Nuxt puts that global in the
 * separate tsconfig it generates *for* the config file. Importing it from
 * `nuxt/config` instead was tried and is worse — that signature is the base
 * `NuxtConfig` without the augmentations modules add, so `tailwindcss: { … }`
 * stops being a known property and the config stops typechecking for real.
 *
 * Declaring it generic and pass-through here keeps the config file checked the
 * way it was before this spec existed — which is to say, by Nuxt's own program,
 * with the real types — and lets this one read it.
 */
declare global {
  var defineNuxtConfig: <T>(config: T) => T;
}

describe('nuxt.config.ts', () => {
  let config: ConfigShape;

  beforeEach(async () => {
    // The shipped file, evaluated the way Nuxt evaluates it: `defineNuxtConfig`
    // is the identity function, so what comes back is the object the application
    // really ships.
    vi.stubGlobal('defineNuxtConfig', (given: ConfigShape) => given);
    vi.resetModules();
    const module = await import('../../nuxt.config');
    config = module.default as unknown as ConfigShape;
  });

  it('does not auto-import app/types, whose index re-exports its siblings', () => {
    // Scanned, every name in `app/types` was found twice (in its own file and in the
    // index), and every build and Storybook run printed a "Duplicated imports" warning per
    // name. Code imports its types from `~/types` by name, so nothing loses an import.
    const dirs = [
      '/project/apps/webapp/app/composables',
      '/project/apps/webapp/app/utils',
      '/project/apps/webapp/app/types',
      '/project/apps/webapp/shared/types',
    ];
    config.hooks?.['imports:dirs']?.(dirs);
    expect(dirs).toEqual([
      '/project/apps/webapp/app/composables',
      '/project/apps/webapp/app/utils',
      '/project/apps/webapp/shared/types',
    ]);
  });

  it('registers the store module the auth store needs', () => {
    expect(config.modules).toContain('@pinia/nuxt');
  });

  // The four Atomic Design layers, which the layering gate and this list have to
  // agree about. Asserted here because the same "registration by list" argument
  // applies: a layer dropped from this array stops auto-importing and nothing
  // else notices until a component renders as an unknown tag.
  it('still registers all four component layers', () => {
    expect(config.components?.map((entry) => entry.path)).toEqual([
      '~/components/atoms',
      '~/components/molecules',
      '~/components/organisms',
      '~/components/templates',
    ]);
  });

  // Nuxt puts the request URL — query string included — into the payload of any
  // page it renders on the server (`payload.path`), whether or not the page
  // reads it. The challenge page can be reached with a single-use token in its
  // query, so it is rendered by the browser alone; this entry is the only thing
  // that says so, and it has no behaviour under the runner to assert instead.
  // Confirmed against a real build: with the rule, a request carrying a
  // sentinel token comes back with no trace of it; without, the sentinel is in
  // `__NUXT_DATA__`.
  it('renders the challenge page on the client only', () => {
    expect(config.routeRules?.['/mfa/challenge']?.ssr).toBe(false);
  });

  // The referrer policy is a response header on the route, not a tag the page
  // adds: the page's own `<meta>` would arrive after the requests it is meant to
  // cover. Only the header is there for the first of them.
  it('serves the challenge page with a no-referrer policy as a header', () => {
    expect(config.routeRules?.['/mfa/challenge']?.headers?.['referrer-policy']).toBe('no-referrer');
  });

  // `__FORGE_SCOPE__/core` is CommonJS, and it is a linked workspace package, which Vite's
  // dev server does not pre-bundle on its own: it serves `dist/*.js` to the browser
  // as-is, the browser finds no named exports in a CommonJS file, and the page never
  // hydrates. Nothing but a running dev server shows it: `nuxt build` converts
  // CommonJS itself, and this runner reads core through Node. Every subpath the
  // application can import has to be on the pre-bundle list, so the list is checked
  // against core's own `exports` map rather than a copy of it.
  it('pre-bundles every application subpath core exports, so the dev server can serve it', () => {
    const corePackage: CorePackageShape = corePackageJson;
    const applicationSubpaths = Object.keys(corePackage.exports)
      .filter((subpath) => !subpath.endsWith('/testing'))
      .map((subpath) => subpath.replace(/^\./, '__FORGE_SCOPE__/core'));

    expect(applicationSubpaths.length).toBeGreaterThan(0);
    expect(config.vite?.optimizeDeps?.include).toEqual(expect.arrayContaining(applicationSubpaths));
  });

  // The pre-bundle is cached under `node_modules/.cache/vite`, keyed on the lockfile and
  // this config, not on what is in `libs/core/dist`. Rebuilding core (the dev CMD does it
  // on every start) leaves the cached copy as it was: a symbol core adds or moves is
  // `undefined` in the browser while every test and typecheck passes, and only a running
  // dev server fails. Re-bundling on every dev start costs seconds and makes the dev server
  // serve the core that was just built.
  it('re-bundles on every dev start, so a rebuilt core is what the browser gets', () => {
    expect(config.vite?.optimizeDeps?.force).toBe(true);
  });
});
