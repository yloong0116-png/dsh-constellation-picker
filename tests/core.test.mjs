import { test } from "node:test";
import assert from "node:assert/strict";

import { effortsOf, effortLabel } from "../src/core/reasoning.js";
import {
  toRoutes,
  toCards,
  toProviders,
  filterChoices,
  splitName,
  toWarnings,
  modelKey,
  isRateLabel,
} from "../src/core/catalog.js";
import { vendorOf, VENDORS } from "../src/core/vendor.js";
import { createPickerController } from "../src/adapter/controller.js";

// ── routes: one host entry in, one route out ───────────────────────────────

test("toRoutes: every host entry becomes exactly one route", () => {
  const routes = toRoutes([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" },
        { id: "workbuddy/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash · WorkBuddy" },
      ],
    },
    { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash" }] },
  ]);
  assert.equal(routes.length, 3, "nothing is dropped or invented");
  assert.deepEqual(
    routes.map((route) => `${route.provider}/${route.model}`),
    ["magpie/deepseek/deepseek-flash", "magpie/workbuddy/deepseek-v4.1-flash", "deepseek-account/deepseek-v4.1-flash"],
  );
  assert.deepEqual(routes.map((route) => route.channel), ["deepseek", "workbuddy", ""]);
});

test("toRoutes: a model id without a slash has no channel", () => {
  const [route] = toRoutes([{ id: "workbuddy", name: "WorkBuddy", models: [{ id: "deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash" }] }]);
  assert.equal(route.channel, "");
  assert.equal(route.providerName, "WorkBuddy");
});

test("splitName: the trailing route label and rate are not part of the name", () => {
  assert.deepEqual(splitName("DeepSeek-V4.1-Flash · DeepSeek"), { name: "DeepSeek-V4.1-Flash", label: "DeepSeek", rate: "" });
  assert.deepEqual(splitName("Hy4 · WorkBuddy · x4.00"), { name: "Hy4", label: "WorkBuddy", rate: "x4.00" });
  assert.deepEqual(splitName("GPT-5"), { name: "GPT-5", label: "", rate: "" });
  assert.deepEqual(splitName(undefined), { name: "", label: "", rate: "" });
  assert.ok(isRateLabel("x0.29"));
  assert.ok(!isRateLabel("GLM-5.3"));
});

test("splitName: a rate never becomes a group or a channel", () => {
  const [route] = toRoutes([{ id: "magpie", name: "Magpie", models: [{ id: "qoder/cmodel", name: "Cantus · Qoder · x8.00" }] }]);
  assert.equal(route.name, "Cantus");
  assert.equal(route.rate, "x8.00");
  assert.equal(route.channel, "qoder");
});

// ── cards: same model, several services ────────────────────────────────────

test("toCards: one model over several services is one card with one route each", () => {
  const cards = toCards(
    toRoutes([
      { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash" }] },
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" },
          { id: "workbuddy/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash · WorkBuddy" },
        ],
      },
    ]),
  );
  assert.equal(cards.length, 1, "three routes to one model are one card");
  const [card] = cards;
  assert.equal(card.routes.length, 3);
  assert.deepEqual(card.routes.map((route) => route.provider), ["deepseek-account", "magpie", "magpie"]);
});

test("toCards: names differing only in case or punctuation are one model", () => {
  assert.equal(modelKey("DeepSeek-V4.1-Flash"), modelKey("Deepseek V4.1 Flash"));
  const cards = toCards(
    toRoutes([
      { id: "workbuddy", name: "WorkBuddy", models: [{ id: "deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash" }] },
      { id: "workbuddy-global", name: "WorkBuddy Global", models: [{ id: "deepseek-v4.1-flash", name: "Deepseek-V4.1-Flash" }] },
    ]),
  );
  assert.equal(cards.length, 1, "the two spellings are the same model");
  assert.equal(cards[0].routes.length, 2, "but they are still two separate services");
});

test("toCards: different versions stay different cards", () => {
  assert.notEqual(modelKey("DeepSeek V4 Pro"), modelKey("DeepSeek V4.1 Pro"));
  const cards = toCards(
    toRoutes([
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro · DeepSeek" },
          { id: "deepseek/deepseek-flash", name: "DeepSeek V4.1 Flash · DeepSeek" },
        ],
      },
    ]),
  );
  assert.equal(cards.length, 2);
});

test("toCards: a duplicated host entry is one route, not two chips", () => {
  const cards = toCards(
    toRoutes([
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-flash", name: "DeepSeek-Flash · DeepSeek" },
          { id: "deepseek/deepseek-flash", name: "DeepSeek-Flash · DeepSeek" },
        ],
      },
    ]),
  );
  assert.equal(cards.length, 1);
  assert.equal(cards[0].routes.length, 1);
});

test("toCards: each route keeps its own reasoning depths and rate", () => {
  const cards = toCards(
    toRoutes([
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-flash", name: "DeepSeek-Flash · DeepSeek", reasoning: { efforts: [{ id: "low", name: "Low" }, { id: "max", name: "Max" }] } },
          { id: "workbuddy/deepseek-flash", name: "DeepSeek-Flash · WorkBuddy · x0.29", reasoning: { efforts: [{ id: "high", name: "High" }] } },
        ],
      },
    ]),
  );
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].routes[0].reasoning.efforts.map((e) => e.id), ["low", "max"]);
  assert.deepEqual(cards[0].routes[1].reasoning.efforts.map((e) => e.id), ["high"]);
  assert.equal(cards[0].routes[1].rate, "x0.29");
});

// ── groups: by provider, never by guess ────────────────────────────────────

test("toProviders: a card lives in the group of its first route", () => {
  const groups = toProviders(
    toCards(
      toRoutes([
        { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash" }] },
        { id: "magpie", name: "Magpie", models: [{ id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" }] },
      ]),
    ),
  );
  assert.deepEqual(groups.map((group) => group.id), ["deepseek-account"]);
  assert.equal(groups[0].cards.length, 1);
  assert.equal(groups[0].cards[0].routes.length, 2, "the other service stays visible on the card");
});

test("toProviders: removing a provider removes its group and leaves the rest", () => {
  const native = { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-v4", name: "DeepSeek-V4" }] };
  const gateway = { id: "magpie", name: "Magpie", models: [{ id: "moonshot/kimi-k3", name: "Kimi K3 · Kimi" }] };
  assert.deepEqual(toProviders(toCards(toRoutes([native, gateway]))).map((g) => g.id), ["deepseek-account", "magpie"]);
  assert.deepEqual(toProviders(toCards(toRoutes([native]))).map((g) => g.id), ["deepseek-account"]);
});

test("toProviders: cards inside a group are sorted by name", () => {
  const groups = toProviders(
    toCards(
      toRoutes([
        {
          id: "magpie",
          name: "Magpie",
          models: [
            { id: "zhipu/glm-5.4", name: "GLM-5.4 · Zhipu GLM" },
            { id: "deepseek/deepseek-flash", name: "DeepSeek-Flash · DeepSeek" },
            { id: "moonshot/kimi-k3", name: "Kimi K3 · Kimi" },
          ],
        },
      ]),
    ),
  );
  assert.deepEqual(groups[0].cards.map((card) => card.name), ["DeepSeek-Flash", "GLM-5.4", "Kimi K3"]);
});

// ── search: every space-separated term must match ──────────────────────────

test("filterChoices: every term must match somewhere on the card", () => {
  const cards = toCards(
    toRoutes([
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro · DeepSeek" },
          { id: "workbuddy/deepseek-flash", name: "DeepSeek-Flash · WorkBuddy" },
        ],
      },
    ]),
  );
  assert.equal(cards.length, 2, "two different model names are two cards");
  assert.equal(filterChoices(cards, "deepseek pro").length, 1);
  assert.equal(filterChoices(cards, "workbuddy").length, 1, "the channel is searchable");
  assert.equal(filterChoices(cards, "deepseek").length, 2);
  assert.equal(filterChoices(cards, "nothing here").length, 0);
  assert.equal(filterChoices(cards, "").length, 2);
});

// ── vendor branding is presentation only ───────────────────────────────────

test("vendorOf: exact id, else the host's own name", () => {
  assert.equal(vendorOf("magpie").label, "Magpie");
  assert.equal(vendorOf("workbuddy-ai").label, "WorkBuddy");
  assert.equal(vendorOf("something-else", "My Gateway").label, "My Gateway");
  assert.equal(vendorOf("", "").label, VENDORS.default.label);
});

test("vendorOf: no substring matching, so two services cannot borrow branding", () => {
  assert.notEqual(vendorOf("workbuddy"), vendorOf("workbuddy-global"), "different ids must not resolve through .includes()");
  assert.equal(vendorOf("workbuddy-global").label, "WorkBuddy Global");
  assert.equal(vendorOf("workbuddy-global", "WorkBuddy Global").label, "WorkBuddy Global");
  assert.equal(vendorOf("unlisted-provider", "Unlisted").label, "Unlisted");
});

// ── reasoning ──────────────────────────────────────────────────────────────

test("effortsOf: copy comes from the name, never from the position", () => {
  const rows = effortsOf({
    reasoning: {
      efforts: [
        { id: "off", name: "Off" },
        { id: "low", name: "Low" },
        { id: "high", name: "High" },
        { id: "max", name: "Max" },
      ],
    },
  });
  assert.deepEqual(rows.map((row) => row.label), ["Off", "Low", "High", "Max"]);
  assert.deepEqual(rows.map((row) => row.sub), ["关闭思考", "极速响应", "深度思考", "最大推理预算"]);
  assert.equal(rows[0].bars, 0);
});

test("effortsOf / effortLabel: models without reasoning advertise a fixed depth", () => {
  assert.deepEqual(effortsOf({}), []);
  assert.equal(effortLabel({}, undefined), "固定深度");
  assert.equal(effortLabel(null, undefined), "固定深度");
});

// ── controller ─────────────────────────────────────────────────────────────

test("controller: passes the host's load failures through", () => {
  const state = { status: "ready", groups: [], current: null, failures: [{ id: "magpie", name: "Magpie", message: "boom" }] };
  const controller = createPickerController({
    directory: { subscribe: () => () => {}, getSnapshot: () => state },
    select: async () => ({ ok: true }),
  });
  assert.equal(controller.getSnapshot().failures[0].message, "boom");
});

test("controller: returns the same snapshot while the directory state is unchanged", () => {
  const state = { status: "ready", groups: [{ id: "magpie", name: "Magpie", models: [{ id: "a/b", name: "B" }] }], current: null };
  const controller = createPickerController({
    directory: { subscribe: () => () => {}, getSnapshot: () => state },
    select: async () => ({ ok: true }),
  });
  assert.equal(controller.getSnapshot(), controller.getSnapshot(), "useSyncExternalStore needs a stable reference");
});

test("toWarnings: names the provider that failed to load", () => {
  assert.deepEqual(toWarnings([{ id: "magpie", name: "Magpie", message: "boom" }]), [{ id: "magpie", text: "Magpie 加载失败：boom" }]);
  assert.equal(toWarnings([{ id: "deepseek-account", message: "x" }])[0].text, "DeepSeek 账号 加载失败：x");
  assert.deepEqual(toWarnings(undefined), []);
});
