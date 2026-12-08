/**
 * Vendor branding and lookup — pure data + pure functions, no DOM, no React.
 */

const brand = (label, icon, color, soft, ink) => ({ label, icon, color, soft, ink });

/** Branding keyed by vendor id; `default` covers anything unknown. */
export const VENDORS = {
  "deepseek-account": brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  "deepseek-official": brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  deepseek: brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  openai: brand("OpenAI", "✦", "#10a37f", "#e8faf4", "#0b7a5f"),
  gemini: brand("Gemini", "✧", "#8b5cf6", "#f2edff", "#6d3fe0"),
  kimi: brand("Kimi", "◉", "#0ea5c4", "#e6fbff", "#0a7f97"),
  anthropic: brand("Claude", "❋", "#d97757", "#fdf0e9", "#b4532f"),
  "claude-account": brand("Claude", "❋", "#d97757", "#fdf0e9", "#b4532f"),
  workbuddy: brand("WorkBuddy", "◇", "#f59e0b", "#fff7e6", "#b45309"),
  magpie: brand("Magpie", "♬", "#d946ef", "#fdf4ff", "#a21caf"),
  glm: brand("GLM", "▣", "#0d9488", "#e6fbf8", "#0f766e"),
  minimax: brand("MiniMax", "◈", "#e11d48", "#ffeef2", "#be123c"),
  qwen: brand("Qwen", "❖", "#4338ca", "#eef0ff", "#3730a3"),
  step: brand("Step", "◫", "#c2410c", "#fff1e7", "#9a3412"),
  mimo: brand("MiMo", "◐", "#65a30d", "#f4fbe6", "#4d7c0f"),
  grok: brand("Grok", "✕", "#334155", "#eef2f6", "#1e293b"),
  doubao: brand("Doubao", "●", "#2563eb", "#eaf2ff", "#1d4ed8"),
  ernie: brand("Ernie", "◎", "#0891b2", "#e6f7fb", "#0e7490"),
  default: brand("Provider", "◇", "#64748b", "#f1f5f9", "#475569"),
};

/**
 * Model families, matched against a model's own name.
 *
 * A gateway serves models from many vendors under one provider id, so the
 * provider alone cannot say which column a model belongs to. The family is
 * read from the model name; anything unmatched falls back to the route label
 * and then to the provider. Order matters only for names that mention two
 * families, so the more specific entries come first.
 */
export const MODEL_FAMILIES = [
  { key: "deepseek", test: /deepseek/i },
  { key: "kimi", test: /kimi|moonshot/i },
  { key: "glm", test: /\bglm\b|zhipu/i },
  { key: "minimax", test: /minimax/i },
  { key: "qwen", test: /qwen|tongyi/i },
  { key: "mimo", test: /mimo/i },
  { key: "step", test: /\bstep\b/i },
  { key: "openai", test: /\bgpt\b|chatgpt|\bcodex\b|\bo[134]\b/i },
  { key: "anthropic", test: /claude|sonnet|opus|haiku/i },
  { key: "gemini", test: /gemini|gemma/i },
  { key: "grok", test: /grok/i },
  { key: "doubao", test: /doubao/i },
  { key: "ernie", test: /ernie/i },
];

/** Vendors rendered as dimmed placeholders when the catalog does not have them. */
export const EXPECTED = [
  brand("OpenAI", "✦", "#10a37f", "#e8faf4", "#0b7a5f"),
  brand("Gemini", "✧", "#8b5cf6", "#f2edff", "#6d3fe0"),
  brand("Kimi", "◉", "#0ea5c4", "#e6fbff", "#0a7f97"),
  brand("Claude", "❋", "#d97757", "#fdf0e9", "#b4532f"),
].map((item, index) => ({ id: ["openai", "gemini", "kimi", "anthropic"][index], ...item }));

/**
 * Resolve a provider to its branding. Exact id first, then a known vendor id
 * contained in the provider id, then the default with the provider's own name.
 */
export function vendorOf(providerId, providerName) {
  const key = String(providerId || "");
  const exact = VENDORS[key] || VENDORS[key.toLowerCase()];
  if (exact) return exact;
  const lower = key.toLowerCase();
  const loose = Object.keys(VENDORS).find((name) => name !== "default" && lower.includes(name));
  if (loose) return VENDORS[loose];
  return { ...VENDORS.default, label: providerName || key || "Provider" };
}

/**
 * Branding for a model family named in `text` (a model name, a route label…),
 * or `null` when no known family is mentioned.
 */
export function modelVendor(text) {
  const value = String(text || "");
  if (!value) return null;
  const hit = MODEL_FAMILIES.find((family) => family.test.test(value));
  return hit ? VENDORS[hit.key] || null : null;
}
