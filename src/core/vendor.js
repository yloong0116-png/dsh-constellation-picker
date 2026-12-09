/**
 * Vendor branding — pure data + pure functions, no DOM, no React.
 *
 * Branding is presentation only. It colours a card and labels a group; it never
 * decides which card a model belongs to, so a new vendor needs no entry here to
 * show up correctly.
 */

const brand = (label, icon, color, soft, ink) => ({ label, icon, color, soft, ink });

/** Branding keyed by vendor id; `default` covers anything unknown. */
export const VENDORS = {
  "deepseek-account": brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  "deepseek-official": brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  deepseek: brand("DeepSeek", "◈", "#4d6bfe", "#eef2ff", "#2b41c4"),
  openai: brand("OpenAI", "✦", "#10a37f", "#e8faf4", "#0b7a5f"),
  gemini: brand("Gemini", "✧", "#8b5cf6", "#f2edff", "#6d3fe0"),
  google: brand("Gemini", "✧", "#8b5cf6", "#f2edff", "#6d3fe0"),
  kimi: brand("Kimi", "◉", "#0ea5c4", "#e6fbff", "#0a7f97"),
  moonshot: brand("Kimi", "◉", "#0ea5c4", "#e6fbff", "#0a7f97"),
  "moonshotai-cn": brand("Kimi", "◉", "#0ea5c4", "#e6fbff", "#0a7f97"),
  anthropic: brand("Claude", "❋", "#d97757", "#fdf0e9", "#b4532f"),
  "claude-account": brand("Claude", "❋", "#d97757", "#fdf0e9", "#b4532f"),
  workbuddy: brand("WorkBuddy", "◇", "#f59e0b", "#fff7e6", "#b45309"),
  "workbuddy-ai": brand("WorkBuddy", "◇", "#f59e0b", "#fff7e6", "#b45309"),
  "workbuddy-global": brand("WorkBuddy Global", "◇", "#f59e0b", "#fff7e6", "#b45309"),
  magpie: brand("Magpie", "♬", "#d946ef", "#fdf4ff", "#a21caf"),
  "magpie-responses": brand("Magpie", "♬", "#d946ef", "#fdf4ff", "#a21caf"),
  qoder: brand("Qoder", "◈", "#0f766e", "#e6fbf8", "#115e59"),
  "qoder-cn": brand("Qoder", "◈", "#0f766e", "#e6fbf8", "#115e59"),
  zhipu: brand("GLM", "▣", "#0d9488", "#e6fbf8", "#0f766e"),
  "minimax-cn": brand("MiniMax", "◈", "#e11d48", "#ffeef2", "#be123c"),
  codex: brand("Codex", "✦", "#10a37f", "#e8faf4", "#0b7a5f"),
  relay: brand("Relay", "◇", "#64748b", "#f1f5f9", "#475569"),
  xiaomi: brand("MiMo", "◐", "#65a30d", "#f4fbe6", "#4d7c0f"),
  default: brand("Provider", "◇", "#64748b", "#f1f5f9", "#475569"),
};

/**
 * Resolve a provider to its branding: exact id, then the provider's own name.
 *
 * Deliberately no substring matching. `workbuddy-ai` and `workbuddy-global` are
 * different services and must never borrow each other's entry by accident; an
 * unlisted id falls through to the default carrying the host's own name.
 */
export function vendorOf(providerId, providerName) {
  const key = String(providerId || "").toLowerCase();
  // Never match a substring: `workbuddy-global` must not resolve to WorkBuddy
  // through an `.includes("workbuddy")` test.
  const known = Object.hasOwn(VENDORS, key) ? VENDORS[key] : null;
  if (known) return known;
  return { ...VENDORS.default, label: providerName || key || "Provider" };
}
