/**
 * Page-level coordination for `<EzoicAd>` components: a duplicate-id guard and a
 * per-tick batcher that coalesces every ad mounting in the same tick into a
 * single `ezstandalone.showAds(...)` call.
 *
 * State is module-global on purpose. A page has exactly one `ezstandalone`
 * instance, so all placeholders — even across separate Vue app instances —
 * should share one duplicate registry and batch into one `showAds` call, which
 * is the most efficient way to hand ids to the ad bundle.
 *
 * Everything here is browser-only; the `<EzoicAd>` component calls in from its
 * client-side lifecycle hooks (`onMounted`/`onUnmounted`), never during SSR.
 */
import type { EzoicCmdFn } from './global';
import type { ShowAdsArg } from './types';

/** Queues a callback on the ezstandalone command queue. */
type PushFn = (fn: EzoicCmdFn) => void;

/** Per-mount batch entry so unmount can cancel before actual `showAds` dispatch. */
interface PendingShowAd {
  arg: ShowAdsArg;
  push: PushFn;
  cancelled: boolean;
  dispatched: boolean;
}

/** Placeholder ids currently mounted, used to detect duplicates. */
const claimedIds = new Set<number>();

/** Placeholders accumulated for the next `showAds` flush. */
let pendingEntries: PendingShowAd[] = [];

/** Whether a microtask flush has already been scheduled for this tick. */
let flushScheduled = false;

/**
 * Claims a placeholder id for a newly mounting ad. Returns `true` if the id was
 * free (the caller now owns it and must release it on unmount), or `false` if
 * an ad with the same id is already mounted (a duplicate the caller must skip).
 */
export function claimAdId(id: number): boolean {
  if (claimedIds.has(id)) return false;
  claimedIds.add(id);
  return true;
}

/** Releases a previously claimed placeholder id (call on unmount). */
export function releaseAdId(id: number): void {
  claimedIds.delete(id);
}

/**
 * Reports whether a placeholder id is currently claimed by a mounted ad. Used by
 * the semantic-location resolver so it never hands out an id another `<EzoicAd>`
 * already owns.
 */
export function isAdIdClaimed(id: number): boolean {
  return claimedIds.has(id);
}

/**
 * Reports whether any `<EzoicAd>` display placeholder is currently mounted on the
 * page. Both numeric-`id` and semantic-`location` placeholders claim an id (a
 * location resolves to one, then claims it), so a non-empty claim registry means
 * at least one display placement is live and will drive the page's initial ad
 * load.
 *
 * The deferred rewarded-init scheduler reads this at its grace deadline to tell a
 * rewarded-only page — where `initRewardedAds` IS the page's ad bootstrap — apart
 * from a page whose display ads will start the initial load on their own.
 */
export function hasMountedPlacements(): boolean {
  return claimedIds.size > 0;
}

/**
 * Adds a placeholder to the pending batch and schedules a microtask flush.
 * Every ad that mounts in the same tick lands in the same batch, so the flush
 * emits exactly one `showAds(...)` carrying all surviving entries.
 *
 * Returns a per-entry cancel function. Calling it before `showAds(...)`
 * actually dispatches (either before the microtask flushes or while the batch
 * waits in a pre-init `ezstandalone.cmd` queue) cancels only this mount's entry
 * and returns `true`; once `showAds(...)` has dispatched, it returns `false`.
 */
export function queueShowAd(arg: ShowAdsArg, push: PushFn): () => boolean {
  const entry: PendingShowAd = {
    arg,
    push,
    cancelled: false,
    dispatched: false,
  };
  pendingEntries.push(entry);
  if (!flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flushShowAds);
  }
  return (): boolean => {
    if (entry.dispatched) return false;
    if (entry.cancelled) return true;
    entry.cancelled = true;
    const idx = pendingEntries.indexOf(entry);
    if (idx !== -1) pendingEntries.splice(idx, 1);
    return true;
  };
}

/** Drains the pending batch into a single queued `showAds` call. */
function flushShowAds(): void {
  flushScheduled = false;
  const entries = pendingEntries;
  pendingEntries = [];
  const live = entries.filter((entry) => !entry.cancelled);
  if (live.length === 0) return;
  const push = live[live.length - 1].push;
  push(() => {
    const active = live.filter((entry) => !entry.cancelled);
    if (active.length === 0) return;
    const ez = window.ezstandalone;
    if (typeof ez?.showAds !== 'function') return;
    // Mark dispatched before invoking external code so a reentrant unmount
    // triggered inside `showAds` still tears down the placeholder.
    for (const entry of active) {
      entry.dispatched = true;
    }
    ez.showAds(...active.map((entry) => entry.arg));
  });
}

/**
 * Clears all module-global batch state. Testing-only: exported so unit tests
 * can isolate cases without leaking claimed ids or a pending flush between
 * them. Not part of the public API (not re-exported from the package entry).
 *
 * @internal
 */
export function resetAdBatchState(): void {
  claimedIds.clear();
  pendingEntries = [];
  flushScheduled = false;
}
