/**
 * Catalog derivation — turns the DSH model directory into the shapes the UI
 * renders. Pure functions: no React, no DOM, no DSH imports.
 *
 * Three layers, and the split is the whole design:
 *
 *   route   one directory entry, exactly as the host listed it. Never merged,
 *           never dropped: every entry is a value the host accepts.
 *   card    the same model reached several ways. Cards merge by model name;
 *           each route keeps its own service, billing and reasoning depths.
 *   group   cards grouped by the provider that owns their preferred route.
 *
 * Grouping is by provider because a provider is the one thing the host states
 * as fact. Nothing here decides whether two services are "the same upstream" —
 * that question has no stable answer, so it is not asked.
 */
import { vendorOf } from "./vendor.js";

const SEPARATOR = "·";

/**
 * A billing multiplier a gateway appends to some model names: `x8.00`, `×4`,
 * `0.29x`. It is a price hint, never an identity and never a group.
 */
const RATE = /^(?:[×x]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[×x])$/i;

/** True when a label segment is only a billing multiplier. */
export const isRateLabel = (text) => RATE.test(String(text || "").trim());

/**
 * Split a gateway display name into its parts. Magpie names models
 * `<model> · <route label>` and appends `· x4.00` for a priced tier:
 * `Hy4 · WorkBuddy · x4.00` → `{ name: "Hy4", label: "WorkBuddy", rate: "x4.00" }`.
 * @param {unknown} raw
 * @returns {{ name: string, label: string, rate: string }}
 */
export function splitName(raw) {
  const parts = String(raw ?? "")
    .split(SEPARATOR)
    .map((part) => part.trim())
    .filter(Boolean);
  let rate = "";
  if (parts.length > 1 && isRateLabel(parts[parts.length - 1])) rate = parts.pop();
  if (!parts.length) return { name: "", label: "", rate: "" };
  return { name: parts[0], label: parts.length > 1 ? parts[parts.length - 1] : "", rate };
}

/** `workbuddy/glm-5.4` → `workbuddy`; ids without a slash have no channel. */
const channelOf = (id) => {
  const cut = id.indexOf("/");
  return cut > 0 ? id.slice(0, cut) : "";
};

/**
 * Identity of a model, ignoring punctuation and case: `DeepSeek V4 Pro`,
 * `DeepSeek-V4-Pro` and `deepseek v4 pro` are one model.
 *
 * The host controls display names, so two entries that are the same model can
 * carry different names. This normalisation is the only matching done, and it
 * is deliberately not a similarity score: `DeepSeek V4 Pro` and
 * `DeepSeek V4.1 Pro` must stay apart.
 */
export function modelKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^0-9a-z\u4e00-\u9fff]+/g, "");
}

/**
 * Flatten `{ groups: [{ id, name, models }] }` into routes. One directory
 * entry in, one route out — nothing is merged or filtered here.
 * @param {{ id: string, name?: string, models?: any[] }[]} groups
 */
export function toRoutes(groups) {
  const out = [];
  for (const group of groups || []) {
    const providerName = group.id === "deepseek-account" ? "DeepSeek 账号" : group.name || group.id;
    for (const model of group.models || []) {
      const id = String(model?.id || "");
      const { name, rate } = splitName(model?.name || id);
      out.push({
        provider: group.id,
        providerName,
        model: id,
        name: name || id,
        channel: channelOf(id),
        rate,
        reasoning: model?.reasoning,
        vendor: vendorOf(group.id, group.name),
      });
    }
  }
  return out;
}

/**
 * Merge routes that are the same model into one card.
 *
 * The card's identity is its name; every route keeps its own provider, model
 * id, channel, rate and reasoning depths, so nothing is lost by merging and
 * nothing is guessed to make it happen.
 * @param {ReturnType<typeof toRoutes>} routes
 */
export function toCards(routes) {
  const order = [];
  const map = new Map();
  for (const route of routes) {
    const key = modelKey(route.name);
    if (!map.has(key)) {
      map.set(key, { key, name: route.name, vendor: route.vendor, routes: [] });
      order.push(key);
    }
    map.get(key).routes.push(route);
  }
  return order.map((key) => {
    const card = map.get(key);
    // The same provider/model listed twice is one route, not two chips.
    const seen = new Set();
    card.routes = card.routes.filter((route) => {
      const id = `${route.provider}/${route.model}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    return card;
  });
}

/**
 * Group cards by the provider that owns their first route.
 *
 * A card merged across providers lives in the group of the route the host
 * listed first; its other routes stay visible on the card.
 * @param {ReturnType<typeof toCards>} cards
 */
export function toProviders(cards) {
  const order = [];
  const map = new Map();
  for (const card of cards) {
    const first = card.routes[0];
    if (!first) continue;
    if (!map.has(first.provider)) {
      map.set(first.provider, { id: first.provider, name: first.providerName, vendor: first.vendor, cards: [] });
      order.push(first.provider);
    }
    map.get(first.provider).cards.push(card);
  }
  return order.map((id) => {
    const group = map.get(id);
    group.cards.sort((a, b) => a.name.localeCompare(b.name));
    return group;
  });
}

/**
 * Filter cards. Space-separated terms, every term must match somewhere in the
 * model's name, its services or its ids — `deepseek pro` matches
 * `DeepSeek V4 Pro` on any channel.
 * @param {ReturnType<typeof toCards>} cards
 * @param {string} query
 */
export function filterChoices(cards, query) {
  const terms = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return cards;
  return cards.filter((card) => {
    const haystack = [
      card.name,
      card.vendor.label,
      ...card.routes.flatMap((route) => [route.providerName, route.channel, route.model]),
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

/**
 * Providers the host could not list. A channel that fails to load simply has
 * no models, so without this the panel would look like nothing is connected.
 * @param {{ id?: string, name?: string, message?: string }[]} failures
 * @returns {{ id: string, text: string }[]}
 */
export function toWarnings(failures) {
  return (failures || []).map((failure) => {
    const id = String(failure?.id || "");
    const name = id === "deepseek-account" ? "DeepSeek 账号" : failure?.name || id || "未知来源";
    return { id, text: `${name} 加载失败：${failure?.message || "未知错误"}` };
  });
}
