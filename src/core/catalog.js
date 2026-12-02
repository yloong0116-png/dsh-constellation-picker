/**
 * Catalog derivation — turns the DSH model directory into the shapes the UI
 * renders. Pure functions: no React, no DOM, no DSH imports.
 */
import { vendorOf, EXPECTED } from "./vendor.js";
import { tierOf, badgesOf } from "./classifier.js";

/**
 * Gateway routing: `group/<name>` is a routing group, while `auto/<x>` and
 * `<vendor>/<x>` are the concrete routes inside it. Ids without a slash belong
 * to a real provider and stay visible.
 */
const isRouteGroup = (model) => /^group\//i.test(String(model?.id || ""));
const isInnerRoute = (model) => {
  const id = String(model?.id || "");
  return id.includes("/") && !isRouteGroup(model);
};
/** Magpie channels list routing groups only — never the routes they resolve to. */
const isRouteProvider = (providerId, models) =>
  /^magpie/i.test(String(providerId || "")) || models.some(isRouteGroup);

/**
 * Flatten `{ groups: [{ id, name, models }] }` into UI-ready choices.
 * Providers that expose routing groups list only those groups — never the
 * models a group routes to.
 * @param {{ id: string, name?: string, models?: any[] }[]} groups
 * @returns {Array<{ provider: string, providerName: string, vendor: object, model: string, name: string, reasoning?: object, tier: string, badges: string[] }>}
 */
export function toChoices(groups) {
  const out = [];
  for (const group of groups || []) {
    const vendor = vendorOf(group.id, group.name);
    const providerName = group.id === "deepseek-account" ? "DeepSeek 账号" : group.name || group.id;
    const models = (group.models || []).filter((model) => !isInnerRoute(model));
    const listed = isRouteProvider(group.id, models) ? models.filter(isRouteGroup) : models;
    for (const model of listed) {
      out.push({
        provider: group.id,
        providerName,
        vendor,
        model: model.id,
        name: String(model.name || model.id).replace(/\s*·\s*routing group\s*$/i, ""),
        reasoning: model.reasoning,
        tier: tierOf(model),
        badges: badgesOf(model),
        routeGroup: isRouteGroup(model),
      });
    }
  }
  // The one routing group the user selects directly. Injected explicitly so the
  // option never depends on how the host groups the gateway catalog.
  const hasMagpie = (groups || []).some((group) => /^magpie/i.test(String(group?.id || "")));
  if (hasMagpie && !out.some((choice) => choice.model === "group/smart-split")) {
    out.push({
      provider: "magpie",
      providerName: "Magpie 路由组",
      vendor: vendorOf("magpie", "Magpie 路由组"),
      model: "group/smart-split",
      name: "难题给强模型，简单的给便宜模型",
      reasoning: undefined,
      tier: "flagship",
      badges: [],
      routeGroup: true,
    });
  }
  return out;
}

/**
 * Group choices into vendor columns, appending dimmed placeholders for vendors
 * that are expected but not connected.
 * @param {ReturnType<typeof toChoices>} choices
 * @param {{ limit?: number }} [options]
 */
export function toProviders(choices, options = {}) {
  const limit = options.limit ?? 7;
  const order = [];
  const map = new Map();
  for (const choice of choices) {
    if (!map.has(choice.provider)) {
      map.set(choice.provider, { id: choice.provider, vendor: choice.vendor, models: [] });
      order.push(choice.provider);
    }
    map.get(choice.provider).models.push(choice);
  }
  const live = order.map((id) => map.get(id));
  const ghosts = EXPECTED.filter((item) => !live.some((column) => column.vendor.label === item.label)).map((item) => ({
    id: `ghost:${item.id}`,
    vendor: item,
    models: [],
    ghost: true,
  }));
  // Never drop a connected route group: `limit` only reserves room for optional
  // disconnected-vendor placeholders. This keeps newly added routes selectable.
  return [...live, ...ghosts.slice(0, Math.max(0, limit - live.length))];
}

/**
 * Case-insensitive filter over model name / vendor / provider name.
 * @param {ReturnType<typeof toChoices>} choices
 * @param {string} query
 */
export function filterChoices(choices, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return choices;
  return choices.filter((choice) =>
    `${choice.name} ${choice.vendor.label} ${choice.providerName}`.toLowerCase().includes(needle),
  );
}
