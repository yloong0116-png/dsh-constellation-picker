import { test } from "node:test";
import assert from "node:assert/strict";

import { tierOf, badgesOf } from "../src/core/classifier.js";
import { vendorOf, VENDORS } from "../src/core/vendor.js";
import { effortsOf, effortLabel } from "../src/core/reasoning.js";
import { toChoices, toProviders, filterChoices, splitName, toWarnings, mergeRoutes, modelKey, choiceOf, choiceKey, isRateLabel } from "../src/core/catalog.js";
import { createPickerController } from "../src/adapter/controller.js";

test("tierOf: reasoning keywords win over the generic bucket", () => {
  assert.equal(tierOf({ name: "DeepSeek-R1" }), "reasoning");
  assert.equal(tierOf({ name: "Gemini 4 Pro" }), "reasoning");
  assert.equal(tierOf({ name: "GPT-5 mini" }), "lite");
  assert.equal(tierOf({ name: "DeepSeek-V4" }), "flagship");
});

test("tierOf: reject list beats the reasoning regex", () => {
  // contains "pro" but is explicitly a fast model
  assert.equal(tierOf({ name: "Flash Pro" }), "lite");
});

test("badgesOf: derives at most two short badges", () => {
  assert.deepEqual(badgesOf({ name: "Gemini 4 Pro 1M" }), ["1M"]);
  assert.deepEqual(badgesOf({ name: "GPT-4o Vision" }), ["多模态"]);
  assert.deepEqual(badgesOf({ name: "Plain Model" }), []);
});

test("vendorOf: exact id, fuzzy id, then fallback to the provider name", () => {
  assert.equal(vendorOf("openai").label, "OpenAI");
  assert.equal(vendorOf("openai-compatible").label, "OpenAI");
  assert.equal(vendorOf("something-else", "My Gateway").label, "My Gateway");
  assert.equal(vendorOf("", "").label, VENDORS.default.label);
});

test("effortsOf: keeps the vendor's own names, never assumes Low/High by index", () => {
  const rows = effortsOf({
    reasoning: { efforts: [{ id: "l", name: "Minimal" }, { id: "h", name: "High" }] },
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.label), ["Minimal", "High"]);
  assert.equal(rows[0].sub, "极速响应");
  assert.equal(rows[1].sub, "平衡速度与推理");
  assert.deepEqual(rows.map((r) => r.bars), [2, 4]);
});

test("effortsOf / effortLabel: models without reasoning advertise a fixed depth", () => {
  assert.deepEqual(effortsOf({}), []);
  assert.equal(effortLabel({}, undefined), "固定深度");
  assert.equal(effortLabel(null, undefined), "固定深度");
});

test("effortLabel: falls back to defaultEffort and raw ids", () => {
  const choice = { reasoning: { efforts: [{ id: "a", name: "Low" }, { id: "b", name: "High" }], defaultEffort: "b" } };
  assert.equal(effortLabel(choice, undefined), "High");
  assert.equal(effortLabel(choice, "a"), "Low");
  assert.equal(effortLabel(choice, "zzz"), "zzz");
});

test("splitName: splits a gateway display name on the last separator only", () => {
  assert.deepEqual(splitName("DeepSeek-V4.1-Flash · DeepSeek"), { name: "DeepSeek-V4.1-Flash", label: "DeepSeek", rate: "" });
  assert.deepEqual(splitName("难题给强模型，简单的给便宜模型 · routing group"), {
    name: "难题给强模型，简单的给便宜模型",
    label: "routing group",
    rate: "",
  });
  assert.deepEqual(splitName("GPT-5"), { name: "GPT-5", label: "", rate: "" });
  assert.deepEqual(splitName(undefined), { name: "", label: "", rate: "" });
});

test("splitName: a trailing billing multiplier is a rate, not the vendor", () => {
  assert.deepEqual(splitName("Hy4 · WorkBuddy · x4.00"), { name: "Hy4", label: "WorkBuddy", rate: "x4.00" });
  assert.deepEqual(splitName("Hy3 · Qoder · 0.29x"), { name: "Hy3", label: "Qoder", rate: "0.29x" });
  assert.deepEqual(splitName("Cantus · ×8"), { name: "Cantus", label: "", rate: "×8" });
  assert.ok(isRateLabel("x0.00"));
  assert.ok(!isRateLabel("GLM-5.3"));
});

test("toChoices: a price tier never becomes a vendor column", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "workbuddy/hy4std", name: "Hy4 · WorkBuddy · x4.00" },
        { id: "qoder/cmodel", name: "Cantus · Qoder · x8.00" },
        { id: "workbuddy/hy4flash-free", name: "Hy4 flash (FREE) · WorkBuddy · x0.00" },
      ],
    },
  ]);
  const labels = choices.map((choice) => choice.vendor.label);
  assert.ok(!labels.some((label) => /^[x×]\d/i.test(label)), `a rate leaked into a column: ${labels.join(", ")}`);
  assert.deepEqual(choices.map((choice) => choice.rate), ["x4.00", "x8.00", "x0.00"]);
  assert.deepEqual(choices.map((choice) => choice.name), ["Hy4", "Cantus", "Hy4 flash (FREE)"]);
});

test("toChoices: joins vendor branding and classification", () => {
  const choices = toChoices([
    { id: "openai", name: "OpenAI", models: [{ id: "gpt-5-mini", name: "GPT-5 mini" }] },
  ]);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].vendor.label, "OpenAI");
  assert.equal(choices[0].tier, "lite");
});

test("toProviders: removing a provider removes its column and leaves the native models", () => {
  const native = { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-v4", name: "DeepSeek-V4" }] };
  const gateway = {
    id: "magpie",
    name: "Magpie",
    models: [
      { id: "moonshot/kimi-k3", name: "Kimi K3 · Kimi" },
      { id: "zhipu/glm-5.4", name: "GLM-5.4 · Zhipu GLM" },
    ],
  };
  const before = toProviders(toChoices([native, gateway]));
  assert.deepEqual(before.map((column) => column.vendor.label), ["DeepSeek", "Kimi", "GLM"]);

  const after = toProviders(toChoices([native]));
  assert.deepEqual(after.map((column) => column.vendor.label), ["DeepSeek"], "a removed provider must leave nothing behind");
  assert.deepEqual(after[0].models.map((choice) => choice.name), ["DeepSeek-V4"]);
});

test("toProviders: a vendor without a model contributes no column", () => {
  const choices = toChoices([{ id: "deepseek-official", name: "DeepSeek", models: [{ id: "v4", name: "DeepSeek-V4" }] }]);
  const providers = toProviders(choices);
  assert.equal(providers.length, 1, `only the connected vendor may appear: ${providers.map((p) => p.vendor.label).join(", ")}`);
  assert.equal(providers[0].models.length, 1);
});

test("toProviders: every connected vendor gets a column, however many there are", () => {
  const groups = Array.from({ length: 9 }, (_, index) => ({
    id: `route-${index + 1}`,
    name: `Route ${index + 1}`,
    models: [{ id: `model-${index + 1}`, name: `Model ${index + 1}` }],
  }));
  const providers = toProviders(toChoices(groups));
  assert.equal(providers.length, 9);
});

test("toChoices: every model the host lists stays selectable, gateway routes included", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "group/smart-split", name: "难题给强模型，简单的给便宜模型 · routing group" },
        { id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" },
        { id: "moonshot/kimi-k3", name: "Kimi K3 · Kimi" },
      ],
    },
    { id: "magpie-responses", name: "Magpie · Responses", models: [{ id: "codex/gpt-6-luna", name: "GPT-6 Luna · ChatGPT" }] },
  ]);
  assert.deepEqual(
    choices.map((choice) => `${choice.provider}/${choice.model}`),
    [
      "magpie/group/smart-split",
      "magpie/deepseek/deepseek-flash",
      "magpie/moonshot/kimi-k3",
      "magpie-responses/codex/gpt-6-luna",
    ],
  );
});

test("toChoices: a gateway route is named by its model, channelled by its id, branded by its family", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "workbuddy/minimax-m4", name: "MiniMax-M4 · WorkBuddy" },
        { id: "qoder-cn/qmodel_latest", name: "Qwen4-Max · Qoder CN" },
      ],
    },
  ]);
  assert.deepEqual(choices.map((choice) => choice.name), ["MiniMax-M4", "Qwen4-Max"]);
  assert.deepEqual(choices.map((choice) => choice.channel), ["workbuddy", "qoder-cn"]);
  assert.deepEqual(choices.map((choice) => choice.vendor.label), ["MiniMax", "Qwen"]);
  assert.deepEqual(choices.map((choice) => choice.tier), ["flagship", "reasoning"]);
  assert.deepEqual(choices.map((choice) => choice.provider), ["magpie", "magpie"]);
});

test("toChoices: a routing group gets its own column instead of a model column", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [{ id: "group/smart-split", name: "难题给强模型，简单的给便宜模型 · routing group" }],
    },
  ]);
  assert.equal(choices[0].name, "难题给强模型，简单的给便宜模型");
  assert.equal(choices[0].vendor.label, "Magpie 路由组");
  assert.equal(choices[0].routeGroup, true);
  assert.equal(choices[0].channel, "");
});

test("toChoices: the channel prefix never leaks into tier or badges", () => {
  const choices = toChoices([
    { id: "magpie-responses", name: "Magpie · Responses", models: [{ id: "codex/gpt-6-luna", name: "GPT-6 Luna · ChatGPT" }] },
  ]);
  assert.deepEqual(choices[0].badges, []);
  assert.equal(choices[0].tier, "flagship");
  assert.equal(choices[0].vendor.label, "OpenAI");
});

test("toChoices: an unknown family falls back to the route label, then to the provider", () => {
  const choices = toChoices([
    { id: "magpie", name: "Magpie", models: [{ id: "workbuddy/hy4flash-free", name: "Hy4 flash (FREE) · WorkBuddy" }] },
    { id: "mystery", name: "Mystery", models: [{ id: "thing", name: "Thing" }] },
  ]);
  assert.equal(choices[0].vendor.label, "WorkBuddy");
  assert.equal(choices[0].tier, "lite");
  assert.equal(choices[1].vendor.label, "Mystery");
});

test("toProviders: columns follow the model vendor, so gateway routes join their vendor", () => {
  const providers = toProviders(
    toChoices([
      { id: "deepseek-account", name: "DeepSeek", models: [{ id: "deepseek-chat", name: "DeepSeek-V4" }] },
      {
        id: "magpie",
        name: "Magpie",
        models: [
          { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro · DeepSeek" },
          { id: "moonshot/kimi-k3", name: "Kimi K3 · Kimi" },
        ],
      },
    ]),
  );
  assert.deepEqual(providers.map((column) => column.vendor.label), ["DeepSeek", "Kimi"]);
  assert.equal(providers[0].models.length, 2, "the gateway route must land in the DeepSeek column");
});

test("effortsOf: keeps all five gateway levels and reads off / xhigh on their own terms", () => {
  const rows = effortsOf({
    reasoning: {
      efforts: [
        { id: "low", name: "Low" },
        { id: "medium", name: "Medium" },
        { id: "high", name: "High" },
        { id: "xhigh", name: "Xhigh" },
        { id: "max", name: "Max" },
      ],
    },
  });
  assert.equal(rows.length, 5);
  assert.equal(rows[3].sub, "超高推理预算");
  assert.equal(rows[4].sub, "最大推理预算");

  const off = effortsOf({ reasoning: { efforts: [{ id: "off", name: "Off" }, { id: "high", name: "High" }] } });
  assert.equal(off[0].label, "Off");
  assert.equal(off[0].sub, "关闭思考");
  assert.equal(off[0].bars, 0);
});

test("filterChoices: also matches the gateway channel and the model id", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "workbuddy/minimax-m4", name: "MiniMax-M4 · WorkBuddy" },
        { id: "qoder-cn/qmodel_latest", name: "Qwen4-Max · Qoder CN" },
      ],
    },
  ]);
  assert.equal(filterChoices(choices, "qoder-cn").length, 1);
  assert.equal(filterChoices(choices, "workbuddy").length, 1);
  assert.equal(filterChoices(choices, "qwen").length, 1);
});

test("mergeRoutes: a duplicated catalog entry never becomes a second chip", () => {
  const group = {
    id: "magpie",
    name: "Magpie",
    models: [
      { id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" },
      { id: "deepseek/deepseek-flash", name: "DeepSeek-V4.1-Flash · DeepSeek" },
      { id: "workbuddy/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash · WorkBuddy" },
    ],
  };
  const [choice] = toChoices([group]);
  assert.equal(choice.routes.length, 2, `routes: ${choice.routes.map((r) => r.model).join(", ")}`);
  assert.deepEqual(choice.routes.map((route) => route.channel), ["deepseek", "workbuddy"]);
});

test("mergeRoutes: one model over several channels becomes one choice", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro · DeepSeek" },
        { id: "workbuddy/deepseek-v4-pro", name: "DeepSeek V4 Pro · WorkBuddy" },
        { id: "qoder/dmodel", name: "DeepSeek-V4-Pro · Qoder" },
        { id: "qoder-cn/dmodel", name: "DeepSeek-V4-Pro · Qoder CN" },
      ],
    },
  ]);
  assert.equal(choices.length, 1, "four routes to one model must collapse into one card");
  const [choice] = choices;
  assert.equal(choice.name, "DeepSeek V4 Pro");
  assert.deepEqual(choice.routes.map((route) => route.channel), ["deepseek", "workbuddy", "qoder", "qoder-cn"]);
  assert.equal(choice.provider, "magpie");
  assert.equal(choice.model, "deepseek/deepseek-v4-pro", "the native channel wins");
  assert.equal(choiceKey(choice), "magpie/deepseek/deepseek-v4-pro");
});

test("mergeRoutes: punctuation and case do not split one model in two", () => {
  assert.equal(modelKey("DeepSeek V4 Pro"), modelKey("DeepSeek-V4-Pro"));
  assert.equal(modelKey("MiniMax-M4"), modelKey("minimax m4"));
  assert.notEqual(modelKey("DeepSeek V4 Pro"), modelKey("DeepSeek V4.1 Pro"));
});

test("mergeRoutes: different models keep separate cards even on the same vendor", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "qoder/qmodel_latest", name: "Qwen4-Max · Qoder" },
        { id: "qoder/qfmodel", name: "Qwen3.8-Flash · Qoder" },
      ],
    },
  ]);
  assert.equal(choices.length, 2);
});

test("mergeRoutes: routing groups are never merged with each other", () => {
  const choices = toChoices([
    { id: "magpie", name: "Magpie", models: [{ id: "group/smart-split", name: "智能 · routing group" }] },
    { id: "magpie-responses", name: "Magpie · Responses", models: [{ id: "group/smart-split", name: "智能 · routing group" }] },
  ]);
  assert.equal(choices.length, 2);
  assert.ok(choices.every((choice) => choice.routeGroup));
});

test("mergeRoutes: the merged choice keeps the reasoning of its primary route", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "workbuddy/minimax-m4", name: "MiniMax-M4 · WorkBuddy", reasoning: { efforts: [{ id: "high", name: "High" }], defaultEffort: "high" } },
        { id: "minimax-cn/MiniMax-M4", name: "MiniMax-M4 · MiniMax (China)", reasoning: { efforts: [{ id: "low", name: "Low" }, { id: "max", name: "Max" }], defaultEffort: "low" } },
      ],
    },
  ]);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].model, "minimax-cn/MiniMax-M4");
  assert.deepEqual(choices[0].reasoning.efforts.map((effort) => effort.id), ["low", "max"]);
  assert.deepEqual(choices[0].routes[1].reasoning.efforts.map((effort) => effort.id), ["high"]);
});

test("choiceOf: finds the card that owns a selection made on any channel", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro · DeepSeek" },
        { id: "qoder/dmodel", name: "DeepSeek-V4-Pro · Qoder" },
      ],
    },
  ]);
  const qi = choiceOf(choices, { provider: "magpie", model: "qoder/dmodel" });
  assert.ok(qi, "a qoder selection must still light up the merged card");
  assert.equal(choiceOf(choices, { provider: "magpie", model: "nope" }), null);
  assert.equal(choiceOf(choices, null), null);
});

test("toWarnings: names the provider that failed to load", () => {
  assert.deepEqual(toWarnings([{ id: "magpie", name: "Magpie", message: "boom" }]), [
    { id: "magpie", text: "Magpie 加载失败：boom" },
  ]);
  assert.equal(toWarnings([{ id: "deepseek-account", name: "DeepSeek", message: "x" }])[0].text, "DeepSeek 账号 加载失败：x");
  assert.equal(toWarnings([{ id: "qoder-cn" }])[0].text, "qoder-cn 加载失败：未知错误");
  assert.deepEqual(toWarnings(undefined), []);
});

test("controller: passes the host's load failures through", () => {
  const state = {
    status: "ready",
    groups: [],
    current: null,
    failures: [{ id: "magpie", name: "Magpie", message: "boom" }],
  };
  const controller = createPickerController({
    directory: { subscribe: () => () => {}, getSnapshot: () => state },
    select: async () => ({ ok: true }),
  });
  assert.equal(controller.getSnapshot().failures.length, 1);
  assert.equal(controller.getSnapshot().failures[0].message, "boom");
});

test("filterChoices: matches model, vendor and provider name", () => {
  const choices = toChoices([
    { id: "openai", name: "OpenAI", models: [{ id: "gpt-5", name: "GPT-5" }] },
    { id: "deepseek-official", name: "DeepSeek", models: [{ id: "v4", name: "DeepSeek-V4" }] },
  ]);
  assert.equal(filterChoices(choices, "").length, 2);
  assert.equal(filterChoices(choices, "gpt").length, 1);
  assert.equal(filterChoices(choices, "deep").length, 1);
  assert.equal(filterChoices(choices, "nothing").length, 0);
});
