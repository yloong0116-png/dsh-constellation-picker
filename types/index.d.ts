/**
 * The only type contract of this project. Docs reference this file; keep it real.
 */

/** A reasoning depth advertised by a model. */
export interface ReasoningEffort {
  id: string;
  name: string;
}

/** One selectable route to a model: a provider plus the channel it goes through. */
export interface ModelRoute {
  provider: string;
  providerName: string;
  model: string;
  /** Gateway channel (`workbuddy`, `qoder-cn`, …); empty for a direct provider. */
  channel: string;
  reasoning?: {
    efforts?: ReasoningEffort[];
    defaultEffort?: string;
  };
}

/** One selectable model, already joined with its vendor branding. */
export interface ModelChoice {
  provider: string;
  providerName: string;
  vendor: Vendor;
  model: string;
  /** Display name with the gateway's trailing `· <route label>` removed. */
  name: string;
  /** Channel of the primary route. */
  channel: string;
  /** True for a gateway routing group (`group/…`) that resolves to other models. */
  routeGroup: boolean;
  /** Billing multiplier Magpie appends to some names (`x4.00`), empty when none. */
  rate: string;
  /**
   * Every channel that serves this model, best first. A single model reachable
   * through several channels is one choice, not one per channel; `provider`,
   * `model`, `channel` and `reasoning` describe `routes[0]`.
   */
  routes: ModelRoute[];
  reasoning?: {
    efforts?: ReasoningEffort[];
    defaultEffort?: string;
  };
  /** `reasoning` | `flagship` | `lite` */
  tier: string;
  badges: string[];
}

export interface Vendor {
  label: string;
  icon: string;
  color: string;
  soft: string;
  ink: string;
}

/** One vendor column; `ghost` columns are placeholders for unconnected vendors. */
export interface ProviderColumn {
  /** The vendor label; models of one vendor share a column across providers. */
  id: string;
  vendor: Vendor;
  models: ModelChoice[];
  ghost?: boolean;
}

/** Raw directory state as published by DSH. */
export interface CatalogState {
  status: string;
  error?: string | null;
  groups: Array<{ id: string; name?: string; models?: any[] }>;
  /** Providers the host could not list; they have no models, only a reason. */
  failures?: Array<{ id: string; name?: string; message?: string }>;
  current: { provider: string; model: string; reasoningEffort?: string } | null;
}

/** What the controller hands to any UI. */
export interface PickerState extends CatalogState {
  choices: ModelChoice[];
  providers: ProviderColumn[];
}

/** Framework-agnostic controller: implement a UI against this. */
export interface PickerController {
  getSnapshot(): PickerState;
  subscribe(listener: () => void): () => void;
  load(): void;
  filter(query: string): ModelChoice[];
  select(choice: ModelChoice, effortId?: string): Promise<{ ok: boolean; error?: any }>;
}

/** Props the DSH slot injects into the React UI. */
export interface PickerProps {
  available: boolean;
  directory: { subscribe(fn: () => void): () => void; getSnapshot(): CatalogState };
  load(): void;
  select(selection: { provider: string; model: string; reasoningEffort?: string }): Promise<{ ok: boolean; error?: any }>;
  locked?: boolean;
}
