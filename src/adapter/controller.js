/**
 * Framework-agnostic picker controller.
 *
 * Anything that can render a list can drive this: React, Vue, Svelte, plain DOM.
 * It owns catalog derivation and selection; it knows nothing about styling.
 */
import { toRoutes, toCards, toProviders, filterChoices } from "../core/catalog.js";

/**
 * @param {object} options
 * @param {{ subscribe(fn: () => void): () => void, getSnapshot(): any }} options.directory
 *        DSH model-directory store (or any store with the same shape).
 * @param {(selection: { provider: string, model: string, reasoningEffort?: string }) => Promise<any>} options.select
 * @param {() => void} [options.load]
 */
export function createPickerController({ directory, select, load }) {
  let lastState = null;
  let lastSnapshot = null;

  /**
   * Stable snapshot: the same directory state always returns the same object,
   * which is what `useSyncExternalStore` requires. React calls this several
   * times per render pass, so the identity check is the only recompute gate.
   */
  function getSnapshot() {
    const state = directory.getSnapshot();
    if (state === lastState && lastSnapshot) return lastSnapshot;
    const routes = toRoutes(state?.groups || []);
    const cards = toCards(routes);
    lastState = state;
    lastSnapshot = {
      status: state?.status ?? "ready",
      error: state?.error ?? null,
      groups: state?.groups || [],
      failures: state?.failures || [],
      current: state?.current ?? null,
      routes,
      cards,
      providers: toProviders(cards),
    };
    return lastSnapshot;
  }

  return {
    getSnapshot,
    // Bound once: React re-subscribes whenever the function identity changes.
    subscribe: directory.subscribe.bind(directory),
    load: () => {
      if (typeof load === "function") load();
    },
    filter: (query) => filterChoices(getSnapshot().cards, query),
    /**
     * Switch model. Pass `effortId` only when the caller picked a depth; models
     * without advertised efforts are switched with their default.
     */
    select: (route, effortId) =>
      select({
        provider: route.provider,
        model: route.model,
        ...(effortId !== undefined ? { reasoningEffort: effortId } : {}),
      }),
  };
}
