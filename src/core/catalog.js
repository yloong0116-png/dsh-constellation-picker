/**
 * Catalog derivation — turns the DSH model directory into the shapes the UI
 * renders. Pure functions: no React, no DOM, no DSH imports.
 *
 * A gateway provider (`magpie`, `magpie-responses`, …) lists many vendors'
 * models under one provider id, and names them `<model> · <route label>`.
 * Every model the host lists is selectable, so every model stays visible; the
 * column comes from the model's own family, the channel from its id prefix.
 */
import { vendorOf, modelVendor, EXPECTED } from "./vendor.js";
import { tierOf, badgesOf } from "./classifier.js";

const ROUTE_GROUP_ID = /^group\//i;
const ROUTE_GROUP_LABEL = /^routing\s*group$/i;
const SEPARATOR = "·";

/**
 * A billing multiplier Magpie appends to some model names: `x8.00`, `×4`,
 * `0.29x`. It is a price tier, never a vendor.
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
  if (!parts.length) return { name: "", label: "", rate };
  return {
    name: parts[0],
    label: parts.length > 1 ? parts[parts.length - 1] : "",
    rate,
  };
}

/** `workbuddy/glm-5.4` → `workbuddy`; ids without a slash have no channel. */
const channelOf = (id) => {
  const cut = id.indexOf("/");
  return cut > 0 ? id.slice(0, cut) : "";
};

/** The model part of an id: the channel prefix says nothing about the model. */
const slugOf = (id) => {
  const cut = id.indexOf("/");
  return cut >= 0 ? id.slice(cut + 1) : id;
};

/** A routing group resolves to other models; it is not a model itself. */
const isRouteGroup = (id, label) => ROUTE_GROUP_ID.test(id) || ROUTE_GROUP_LABEL.test(label);

/**
 * Which channel to prefer when the same model is served by several of them.
 * Model-native providers come first (canonical naming, direct upstream), then
 * the resellers. Anything unknown sorts last.
 */
const CHANNEL_PRIORITY = {
  deepseek: 0,
  moonshot: 1,
  zhipu: 2,
  "minimax-cn": 3,
  google: 4,
  codex: 5,
  openai: 6,
  anthropic: 7,
  workbuddy: 20,
  "workbuddy-ai": 21,
  qoder: 30,
  "qoder-cn": 31,
};

/**
 * Identity of a model, ignoring punctuation and case: `DeepSeek V4 Pro`,
 * `DeepSeek-V4-Pro` and `deepseek v4 pro` are one model reached over three
 * channels. Used to stop the same model showing up once per channel.
 */
export function modelKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^0-9a-z\u4e00-\u9fff]+/g, "");
}

const channelRank = (channel) => (channel in CHANNEL_PRIORITY ? CHANNEL_PRIORITY[channel] : 50);

/**
 * Flatten `{ groups: [{ id, name, models }] }` into UI-ready choices.
 * @param {{ id: string, name?: string, models?: any[] }[]} groups
 * @returns {Array<{ provider: string, providerName: string, vendor: object, model: string, name: string, channel: string, reasoning?: object, tier: string, badges: string[], routeGroup: boolean }>}
 */
export function toChoices(groups) {
  const out = [];
  for (const group of groups || []) {
    const providerName = group.id === "deepseek-account" ? "DeepSeek 账号" : group.name || group.id;
    const providerVendor = vendorOf(group.id, group.name);
    for (const model of group.models || []) {
      const id = String(model?.id || "");
      const { name, label, rate } = splitName(model?.name || id);
      const routeGroup = isRouteGroup(id, label);
      // Classify on the model itself: a channel prefix such as `codex/` would
      // otherwise leak into the tier and badge keywords.
      const subject = { name, id: slugOf(id) };
      // A price tier (`x8.00`) is a label Magpie appends, not a vendor: never let
      // it become a column header.
      const vendor = routeGroup
        ? { ...providerVendor, label: `${providerVendor.label} 路由组` }
        : modelVendor(name) || (label && !isRateLabel(label) ? vendorOf(label) : null) || providerVendor;
      const channel = routeGroup ? "" : channelOf(id);
      out.push({
        provider: group.id,
        providerName,
        vendor,
        model: id,
        name: name || id,
        channel,
        rate,
        reasoning: model?.reasoning,
        tier: tierOf(subject),
        badges: badgesOf(subject),
        routeGroup,
        routes: [
          { provider: group.id, providerName, model: id, channel, rate, reasoning: model?.reasoning },
        ],
      });
    }
  }
  return mergeRoutes(out);
}

/**
 * Collapse one model reached over several channels into a single choice.
 * The first route (highest channel priority) becomes the card's identity, and
 * every route stays selectable through `choice.routes`.
 * @param {ReturnType<typeof toChoices>} choices
 */
export function mergeRoutes(choices) {
  const order = [];
  const map = new Map();
  for (const choice of choices) {
    // Routing groups are per-provider; never merge two of them together.
    const key = choice.routeGroup
      ? `group:${choice.provider}|${choice.model}`
      : `${choice.vendor.label}|${modelKey(choice.name)}`;
    if (!map.has(key)) {
      map.set(key, { ...choice, routes: [] });
      order.push(key);
    }
    map.get(key).routes.push(
      ...(choice.routes && choice.routes.length
        ? choice.routes
        : [{ provider: choice.provider, providerName: choice.providerName, model: choice.model, channel: choice.channel, rate: choice.rate, reasoning: choice.reasoning }]),
    );
  }
  return order.map((key) => {
    const merged = map.get(key);
    merged.routes.sort((left, right) => channelRank(left.channel) - channelRank(right.channel));
    const primary = merged.routes[0];
    return {
      ...merged,
      provider: primary.provider,
      providerName: primary.providerName,
      model: primary.model,
      channel: primary.channel,
      rate: primary.rate || merged.rate || "",
      reasoning: primary.reasoning,
    };
  });
}

/** Identity of a choice, stable across re-derivations. */
export const choiceKey = (choice) => `${choice.provider}/${choice.model}`;

/** The choice that owns `current`, whichever channel it was selected on. */
export function choiceOf(choices, current) {
  if (!current) return null;
  return (
    (choices || []).find((choice) =>
      (choice.routes || []).some((route) => route.provider === current.provider && route.model === current.model),
    ) || null
  );
}

/**
 * Group choices into vendor columns, appending dimmed placeholders for vendors
 * that are expected but not connected. Columns follow the model family, so a
 * gateway's routes join the vendor they belong to instead of piling up under
 * the gateway's own name.
 * @param {ReturnType<typeof toChoices>} choices
 * @param {{ limit?: number }} [options]
 */
export function toProviders(choices, options = {}) {
  const limit = options.limit ?? 7;
  const order = [];
  const map = new Map();
  for (const choice of choices) {
    const key = choice.vendor.label;
    if (!map.has(key)) {
      map.set(key, { id: key, vendor: choice.vendor, models: [] });
      order.push(key);
    }
    map.get(key).models.push(choice);
  }
  const live = order.map((key) => map.get(key));
  const ghosts = EXPECTED.filter((item) => !live.some((column) => column.vendor.label === item.label)).map((item) => ({
    id: `ghost:${item.id}`,
    vendor: item,
    models: [],
    ghost: true,
  }));
  // `limit` only reserves room for optional disconnected-vendor placeholders:
  // a connected vendor is never dropped, however many columns there are.
  return [...live, ...ghosts.slice(0, Math.max(0, limit - live.length))];
}

/**
 * Case-insensitive filter over model name / vendor / provider / channel / id.
 * @param {ReturnType<typeof toChoices>} choices
 * @param {string} query
 */
export function filterChoices(choices, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return choices;
  return choices.filter((choice) =>
    `${choice.name} ${choice.vendor.label} ${choice.providerName} ${choice.channel || ""} ${choice.model}`
      .toLowerCase()
      .includes(needle),
  );
}

/**
 * Providers the host could not list. A gateway channel that fails to load
 * simply has no models, so without this the panel would look like the vendor
 * is not connected at all.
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
