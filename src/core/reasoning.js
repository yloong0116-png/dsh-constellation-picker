/**
 * Reasoning-effort mapping — pure functions, keyed by the vendor's own name.
 */

/**
 * Copy per effort name. Looked up by name, never by position: a gateway lists
 * `off, low, high, max`, so index 1 is Low and would otherwise borrow Medium's
 * description.
 */
const COPY = new Map([
  ["off", { sub: "关闭思考", bars: 0 }],
  ["minimal", { sub: "极速响应", bars: 1 }],
  ["low", { sub: "极速响应", bars: 2 }],
  ["medium", { sub: "平衡速度与推理", bars: 3 }],
  ["high", { sub: "深度思考", bars: 4 }],
  ["xhigh", { sub: "超高推理预算", bars: 5 }],
  ["max", { sub: "最大推理预算", bars: 5 }],
  ["extra", { sub: "最大推理预算", bars: 5 }],
]);

/** Gateways offer up to five levels (`low…xhigh, max`); never truncate to four. */
const MAX_ROWS = 6;

/**
 * Map a model's advertised efforts into display rows.
 *
 * The label is always the vendor's own name, and the description comes from
 * that name — a level's meaning never depends on where it sits in the list.
 *
 * @param {{ reasoning?: { efforts?: { id: string, name: string }[] } }} choice
 * @returns {{ id?: string, label: string, sub: string, bars: number }[]}
 */
export function effortsOf(choice) {
  const efforts = (choice?.reasoning?.efforts || []).slice(0, MAX_ROWS);
  return efforts.map((effort, index) => {
    const name = String(effort.name ?? "");
    const known = COPY.get(name.toLowerCase());
    return {
      id: effort.id,
      label: name,
      sub: known ? known.sub : "自定义推理预算",
      // Unknown names still need a bar count that grows with position.
      bars: known ? Math.min(known.bars, 4) : Math.max(1, Math.round(((index + 1) / efforts.length) * 4)),
    };
  });
}

/**
 * Human label for the currently selected effort (falls back to the raw id).
 * @param {{ reasoning?: { efforts?: { id: string, name: string }[], defaultEffort?: string } } | null} choice
 * @param {string|undefined} effortId
 */
export function effortLabel(choice, effortId) {
  const efforts = choice?.reasoning?.efforts || [];
  if (!efforts.length) return "固定深度";
  const id = effortId !== undefined ? effortId : choice.reasoning.defaultEffort;
  if (id === undefined) return "默认";
  const found = efforts.find((effort) => effort.id === id);
  return found ? found.name : String(id);
}
