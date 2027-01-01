# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Sizes-only placements: `<EzoicAd :sizes="['300x250']" />` with no `id` or
  `location` now resolves to the next free generic in-content slot (915 and
  up), defaults `required` to `true` (explicit `:required="false"` is kept),
  shares the batched `showAds(...)` call, and destroys its id on unmount.
  Passing both `id` and `location`, or neither with empty `sizes`, still logs a
  warning and renders nothing.

### Changed

- Updated development tools: Vite to 8.4.6, @vitejs/plugin-vue to 6.1.2,
  vue-tsc to 3.4.5, Prettier to 3.10.3, typescript-eslint to 8.79.0, Vue to
  3.5.49, ESLint to 10.17.0, eslint-config-prettier to 10.3.0, @vue/test-utils
  to 2.6.0, globals to 17.15.1, minimatch and glob overrides to 11.0.26 and
  15.0.14, the examples' Node types to 26.6.12, the lockfile's semver to 7.8.6
  (GHSA-rfgr-cjwv-66j6, development tools only), and the lockfile's parse5 to
  8.1.1 (GHSA-wp8c-jm64-5g84, test environment only via jsdom).
- The examples demo's dynamic placements are now sizes-only, and its
  simulated SPA routes use `longer_content`/`longest_content` so generic
  in-content slots stay free.

### Fixed

- Unmounting an `<EzoicAd>` before its batched `showAds(...)` call dispatches
  (including while waiting in a pre-init `ezstandalone.cmd` queue) now cancels
  that mount's pending entry and skips `destroyPlaceholders(id)` instead of
  destroying first and requesting the removed slot later. Surviving ads in the
  same tick still batch into one `showAds(...)` call, same-id remounts stay
  independent, and placeholders that already dispatched still clean up on
  unmount.
- Consent listeners now detach when their first callback arrives after unmount,
  including when the full CMP replaces its bootstrap API. Late or repeated
  callbacks leave consent state unchanged and request removal once.

- Script injection now reuses host-provided CMP, standalone, analytics, rewarded,
  and Open Video tags whose browser-resolved URLs match, including
  protocol-relative and relative URLs. Missing CMP scripts and the command stub
  stay ahead of an existing standalone bundle.
- README display-ad examples now use distinct 900-range positions with explicit
  sizes and required fill behavior. The raw-div SPA recipe supplies full
  descriptors on initial mount and every route change; the managed-mode docs
  clarify that numeric ids alone cannot configure zero-config placements.
- The examples guide now documents its real Open Video id and the default
  rewarded setup, which does not require a publisher-supplied loader URL.

### Security

- Pinned development-only minimatch 11.0.10 and glob 14.0.7 to fix
  GHSA-g3hv-75wg-m249 and GHSA-3g3m-2fjr-6pw4 in lint and test tools.
- Development lockfile: bumped the transitive `cross-spawn` dependency from
  7.0.6 to 7.1.2 to address GHSA-ghv9-86vm-4v8m. Lint tooling only.
- Development lockfile: bumped the transitive `undici` dependency (via
  `jsdom`) from 7.30.0 to 7.30.1 to address GHSA-4qv8-2p9j-2685,
  GHSA-f72v-6w45-q472 and GHSA-xjj6-f33q-929c. Test tooling only; the
  published package and its runtime behavior are unchanged.

## [1.0.1] - 2026-07-22

### Added

- Tag-driven npm release workflow (`.github/workflows/publish.yml`) using npm
  Trusted Publishing (OIDC), adapted from ezoic-react-sdk.

### Fixed

- `injectRewardedLoader()` now seeds `window.__ez = window.__ez || {}` before
  injecting the publisher's rewarded loader script. The compiled loader reads
  and writes a global `__ez` namespace at its top level and throws if nothing
  has created it first; standalone integrations with no other Ezoic
  orchestration on the host page never created this object, so the loader
  failed silently before it ever set `ezRewardedAds.ready`.
- `examples/` demo: the always-mounted display panel and the SPA-navigation
  panel no longer request the same zero-config locations at the same time.
  Both panels requesting e.g. `top_of_page`/`mid_content` simultaneously on
  first load triggered a `refresh()` loop in the underlying ad script that
  prevented any placement on the page from settling into a filled state. The
  SPA panel now uses distinct locations (`under_page_title`/`long_content` on
  odd pages, `incontent_5`/`incontent_10` on even pages) that never collide
  with the always-mounted panel's `top_of_page`/`under_first_paragraph`/
  `mid_content`, and the dynamic-content panel uses `under_second_paragraph`
  instead of the already-claimed `bottom_of_page`.
- README status banner: replaced the stale "Status: 0.x, in active development"
  note (which predated the 1.0.0 cut) with the feature-complete 1.0 status.

## [1.0.0] - 2026-07-03

### Changed

- `<EzoicAd location="...">` placements now default `required: true` (the Ezoic ad server only
  treats a zero-config 900-range id as zero-config when it is required). Opt a
  location out with `:required="false"`. Numeric `id` placements are unchanged —
  `required` still defaults to `false`.
- README ad-placement examples updated to the canonical `sizes` + `required`
  pairing: location examples pass explicit `sizes`, and the imperative
  `showAds`/`displayMore` examples use the object form.

### Added

- Feature-complete 1.0.0 release: script management, display ads, single-page-app routing, zero-config location placements, CMP/consent and typed config, rewarded ads, and video are all shipped, unit-tested, and verified end-to-end against live Ezoic ad demand on a production site.
- `examples/` Vite + Vue 3 demo app exercising every SDK feature on one page:
  display ads and zero-config `location` placements, numeric-id placements,
  dynamic incremental `showAds`, simulated SPA navigation via
  `useEzoicPageView()`, consent/config, rewarded ads, and video
  (`<EzoicVideo>`, `<EzoicVideoEmbed>`), with an on-page event log. It resolves
  `@ezoic/vue-sdk` to the built `dist/` via a Vite/tsconfig alias and is wired
  into CI as a separate `examples` build job (typecheck + build). `eslint` now
  ignores `examples/**` (the root lint config is TS-only, no Vue parser). The
  demo also builds to a single self-contained `dist/index.html` with all JS and
  CSS inlined (via `vite-plugin-singlefile`) for portable deployment.
- Video. Two independent components. `<EzoicVideo>` renders an Ezoic video-ad
  placeholder driven by the ad bundle: it takes a publisher-chosen `divId`,
  renders a bare `<div id="<divId>">` (`inheritAttrs: false`), and on mount
  calls `ezstandalone.displayMoreVideo(divId)` alone — the single call that both
  registers the id and loads its ad code (it must not pre-register via
  `defineVideo`, which would make the load a no-op). On unmount it calls
  `destroyVideoPlaceholders(divId)` in `onBeforeUnmount`, while the div is still
  in the DOM, so the id unregisters cleanly; a module-level duplicate guard
  loads a repeated `divId` only once. It requires the plugin and is SSR-safe.
  `<EzoicVideoEmbed>` renders an Open Video inline embed and is self-contained
  (no plugin): it injects `https://open.video/video.js` (async, idempotent) and
  pushes `{ target, videoID, float?, autoplay? }` onto the canonical
  `window.openVideoPlayers` queue, seeding it only when falsy so a live embed
  handler is never clobbered; `float`/`autoplay` are included only when set
  (there is no `loop`), fall-through attributes size the container, and it is
  SSR-safe. `useEzoic()` gains `defineVideo(...)` (register-only),
  `displayMoreVideo(...)`, and `destroyVideoPlaceholders(...)` passthroughs. New
  scripts helpers `ensureOpenVideoQueue`, `injectOpenVideoScript`, and
  `pushOpenVideoPlayer`. New exports: `EzoicVideo`, `EzoicVideoEmbed`,
  `OPEN_VIDEO_SCRIPT_URL`, and the `OpenVideoPlayerEntry`,
  `OpenVideoPlayersQueue`, and `VideoDefineEntry` types; `EzstandaloneGlobal`
  gains the three video methods.
- Dev-mode console warning when an `<EzoicAd location="...">` zero-config
  placement is shown without `sizes`. Location placeholders resolve into the
  reserved 900-range, which has no dashboard sizing, so the warning points to
  the canonical fix (`:sizes="['728x90', '320x50']"`). Numeric `id` placements
  are dashboard-configured and are not warned about. It fires once per shown
  location placement and folds away in a consumer's production build.
- Rewarded ads. New composable `useEzoicRewarded(options?)` wraps
  `window.ezRewardedAds`: `register()` (fire-and-forget pageview tracking) plus
  promise-returning `request`, `show`, `requestAndShow`, `requestWithOverlay`,
  and `contentLocker`. Each callback-style method resolves when the underlying
  ad flow settles (including no-fill and cancellation) with no timers; when
  rewarded ads are unavailable they resolve a typed failure (`status: false`)
  rather than rejecting. A reactive `status` (`idle` → `initiated` →
  `displayed` → `closed`) tracks the flow via the rewarded window events, and a
  reactive `ready` flips once the loader initializes; both are SSR-safe and the
  event listeners detach on unmount. The composable is decoupled from the
  plugin — it manages its own `ezRewardedAds` command-queue stub and can inject
  the loader itself via `useEzoicRewarded({ loaderUrl })`. `useEzoic()` gains an
  `initRewardedAds(placements?)` passthrough for the site-wide rewarded formats
  (anchor, interstitial, video, side rails). The `EzoicPlugin` gains a
  `rewardedLoaderUrl` option that injects the publisher-specific rewarded loader
  (`/porpoiseant/ezadloadrewarded.js`) async after the standalone bundle. New
  exports: `useEzoicRewarded`, the `UseEzoicRewardedOptions` and `EzoicRewarded`
  types, the `EzRewardedGlobal` window type, and the rewarded payload/config
  types (`RewardedRequestResult`, `RewardedShowResult`, `RewardedRequestConfig`,
  `RewardedShowConfig`, `RewardedRequestAndShowConfig`, `RewardedOverlayText`,
  `RewardedRequestWithOverlayConfig`, `RewardedContentLockerConfig`,
  `RewardedContentLockerCallToAction`, `RewardedContentLockerAction`,
  `RewardedSiteWidePlacements`, `RewardedFlowStatus`).
- CMP/consent and typed configuration. `useEzoic()` gains verified passthroughs
  for publisher configuration and ad formats: `config(options)` (a closed,
  typed `EzoicConfigOptions` set — the bundle rejects unknown keys),
  `setEzoicAnchorAd`, `setInterstitialAllowed` / `isInterstitialAllowed`,
  `setOutstreamAllowed` (resolves the effective allowed state) /
  `isOutstreamAllowed`, `hasAnchorAdBeenClosed`, and the consent setters
  `enableConsent`, `setDisablePersonalizedStatistics`,
  `setDisablePersonalizedAds`. `config` is write-only because the public
  `ezstandalone.config` wrapper returns nothing; the boolean queries return the
  bundle's live value once it has loaded and `false` before then. New composable
  `useEzoicConsent()` exposes reactive IAB TCF v2.2 consent state
  (`tcfLoaded`, `consentString`, `gdprApplies`, `eventStatus`) read from
  `window.__tcfapi`; it is SSR-safe and detaches its listener on unmount. New
  exports: `useEzoicConsent`, and the `EzoicConfigOptions`, `EzoicConsentState`,
  `TcfData`, and `TcfApi` types.
- Zero-config placements. `<EzoicAd>` now accepts a semantic `location` name
  (e.g. `location="under_first_paragraph"`) instead of a numeric `id`; the two
  props are mutually exclusive (passing both or neither warns and renders
  nothing). When the ad bundle is loaded the SDK resolves the name via
  `ezstandalone.GetGeneratedIdAsync(location)`; before then it resolves against
  its own copy of Ezoic's reserved location map so the placeholder still appears
  on first paint. Repeated locations resolve to distinct ids (the resolver skips
  ids already claimed by mounted ads), and resolution feeds the same
  same-tick batching and unmount teardown as numeric ids. Location placeholders
  resolve on the client, so they render nothing during SSR. New exports:
  `ID_TO_LOCATION`, `LOCATION_TO_ID`, `LOCATION_ALIASES`, `isKnownLocation`, and
  `resolvedPlaceholderDomId`; `EzstandaloneGlobal` gains `GetGeneratedIdAsync`.
- Single-page-app routing. `useEzoicPageView(routeKey, options?)` turns each
  change of a reactive route key into an Ezoic pageview: scan mode (no `ids`)
  re-requests the new route's ads via `showAds()` and pairs with `<EzoicAd>`;
  managed mode (`ids` provided) destroys the previous route's ids and requests
  the current route's ids. It declares SPA mode itself, watches with
  `flush: 'post'` (the new route's DOM is in place before ads are requested),
  does not fire on the initial render, and is SSR-safe. The `EzoicPlugin`
  gains a `spa` option (declare a single-page app at boot) and a `router`
  option (a Vue Router instance — enables SPA mode and rescans after every
  navigation, coalesced with the ad bundle's built-in navigation monitor so a
  route change fires one ad request). `useEzoic()` adds a
  `setIsSinglePageApplication` passthrough. New exports: `useEzoicPageView`,
  and the `EzoicRouter` and `EzoicPageViewOptions` types.
- `<EzoicAd>` display-placeholder component: renders a bare
  `<div id="ezoic-pub-ad-placeholder-<id>">` (no styling; `inheritAttrs: false`
  so a `class`/`style` never lands on the placeholder) and drives its lifecycle
  through the ad bundle. Every `<EzoicAd>` mounting in the same tick is batched
  into a single `showAds(...)` call; unmount calls `destroyPlaceholders(id)`;
  mounting a duplicate id warns and requests it only once. Props: `id`
  (integer 1–999), `required`, and `sizes`. SSR-safe (the div renders on the
  server; the ad request runs only on the client).
- `useEzoic()` now exposes typed passthroughs to the ezstandalone display
  methods: `showAds`, `displayMore`, `destroyPlaceholders`, `destroyAll`,
  `refreshAds`, and `isEzoicUser`. Each queues its call on the command queue and
  is a no-op during SSR.
- `EzoicPlugin` (`app.use(EzoicPlugin, options)`): injects the Ezoic scripts in
  the required order — Gatekeeper CMP consent scripts (with
  `data-cfasync="false"` set before `src`), then the cmd-queue stub, then the
  async standalone bundle, then an optional analytics loader. Injection is
  idempotent (never double-injects, tolerates scripts already in the host HTML)
  and SSR-safe (no `window`/`document` during server render; Nuxt 3 compatible).
  Options: `cmp` (default `true`) and `analyticsScriptUrl`.
- `useEzoic()` composable exposing the `EzoicApi`: a reactive `ready` flag and a
  `push(fn)` helper that queues work on the ezstandalone command queue (no-op
  during SSR).
- `ezoicInjectionKey` and the `EzoicPluginOptions`, `EzoicApi`,
  `EzstandaloneGlobal`, and `EzoicCmdFn` types.
- CI workflow now declares a least-privilege `permissions: contents: read`.
- Package skeleton: TypeScript, dual ESM/CJS build via Vite library mode,
  `vue` `^3.4` peer dependency, type declarations emitted with
  `vite-plugin-dts`.
- Test harness: Vitest + `@vue/test-utils` + jsdom, with a mount smoke test.
- ESLint flat config (`@eslint/js` + `typescript-eslint`) and Prettier.
- GitHub Actions CI running lint, typecheck, test, build, and
  `npm pack --dry-run` on a Node 20 and 22 matrix.
- Verified foundation exports:
  - Script URLs `STANDALONE_SCRIPT_URL` and `CMP_SCRIPT_URLS` (Gatekeeper
    consent scripts, in required load order).
  - Placeholder DOM contract: `PLACEHOLDER_ID_PREFIX`, `MIN_PLACEHOLDER_ID`,
    `MAX_PLACEHOLDER_ID`, `isValidPlaceholderId`, and `placeholderDomId`.
  - Shared types `ShowAdsPlaceholder` and `ShowAdsArg`.

[Unreleased]: https://github.com/ezoic/ezoic-vue-sdk/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/ezoic/ezoic-vue-sdk/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/ezoic/ezoic-vue-sdk/releases/tag/v1.0.0
