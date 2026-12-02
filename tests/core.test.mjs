import { test } from "node:test";
import assert from "node:assert/strict";

import { tierOf, badgesOf } from "../src/core/classifier.js";
import { vendorOf, VENDORS } from "../src/core/vendor.js";
import { effortsOf, effortLabel } from "../src/core/reasoning.js";
import { toChoices, toProviders, filterChoices } from "../src/core/catalog.js";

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

test("toChoices: joins vendor branding and classification", () => {
  const choices = toChoices([
    { id: "openai", name: "OpenAI", models: [{ id: "gpt-5-mini", name: "GPT-5 mini" }] },
  ]);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].vendor.label, "OpenAI");
  assert.equal(choices[0].tier, "lite");
});

test("toProviders: appends ghost columns for expected vendors", () => {
  const choices = toChoices([{ id: "deepseek-official", name: "DeepSeek", models: [{ id: "v4", name: "DeepSeek-V4" }] }]);
  const providers = toProviders(choices);
  assert.equal(providers[0].models.length, 1);
  assert.ok(providers.some((column) => column.ghost), "expected vendor placeholder missing");
  assert.ok(!providers.some((column) => column.ghost && column.vendor.label === "DeepSeek"));
});

test("toProviders: retains every connected route group beyond the placeholder limit", () => {
  const groups = Array.from({ length: 8 }, (_, index) => ({
    id: index === 7 ? "magpie" : `route-${index + 1}`,
    name: index === 7 ? "Magpie" : `Route ${index + 1}`,
    models: [{ id: index === 7 ? "group/smart-split" : `model-${index + 1}`, name: `Model ${index + 1}` }],
  }));
  const providers = toProviders(toChoices(groups));
  assert.equal(providers.filter((column) => !column.ghost).length, 8);
  assert.ok(providers.some((column) => column.id === "magpie"));
});

test("toChoices: a provider exposing routing groups lists only the groups", () => {
  const choices = toChoices([
    {
      id: "magpie",
      name: "Magpie",
      models: [
        { id: "group/smart-split", name: "难题给强模型，简单的给便宜模型 · routing group" },
        { id: "group/default-auto", name: "Default-Auto · routing group" },
        { id: "auto/kimi-k3", name: "Kimi K3 · routing group" },
        { id: "workbuddy-ai/hy4flash-free", name: "Hy4 flash" },
      ],
    },
    { id: "google", name: "Google", models: [{ id: "gemini-pro-latest", name: "Gemini Pro" }] },
  ]);
  const magpie = choices.filter((choice) => choice.provider === "magpie");
  assert.deepEqual(magpie.map((choice) => choice.model), ["group/smart-split", "group/default-auto"]);
  assert.equal(magpie[0].name, "难题给强模型，简单的给便宜模型");
  assert.ok(magpie.every((choice) => choice.routeGroup));
  assert.equal(choices.filter((choice) => choice.provider === "google").length, 1);
});

test("toProviders: a provider with only inner models contributes no column", () => {
  const providers = toProviders(
    toChoices([
      { id: "magpie", name: "Magpie", models: [{ id: "group/smart-split", name: "难题给强模型 · routing group" }] },
      { id: "magpie-responses", name: "Magpie · Responses", models: [{ id: "codex/gpt-6-luna", name: "GPT-6 Luna" }] },
    ]),
  );
  assert.deepEqual(providers.filter((column) => !column.ghost).map((column) => column.id), ["magpie"]);
});

test("toChoices: inner routes are hidden even when the host splits them per vendor", () => {
  const choices = toChoices([
    { id: "workbuddy-ai", name: "WorkBuddy", models: [{ id: "workbuddy-ai/hy4flash-free", name: "Hy4 flash" }] },
    { id: "auto", name: "Auto", models: [{ id: "auto/fast", name: "Fast" }] },
    { id: "magpie", name: "Magpie", models: [{ id: "group/smart-split", name: "难题给强模型 · routing group" }] },
    { id: "google", name: "Google", models: [{ id: "gemini-pro-latest", name: "Gemini Pro" }] },
  ]);
  assert.deepEqual(choices.map((choice) => choice.model), ["group/smart-split", "gemini-pro-latest"]);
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
