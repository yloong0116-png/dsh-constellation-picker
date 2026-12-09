/**
 * The only type contract of this project. Docs reference this file; keep it real.
 */

/** A reasoning depth advertised by a model. */
export interface ReasoningEffort {
  id: string;
  name: string;
}

/**
 * One directory entry, exactly as the host listed it. A route is never merged
 * away and never dropped: every route is a value the host accepts.
 */
export interface ModelRoute {
  provider: string;
  /** Display name the host gave this provider. */
  providerName: string;
  /** The model id to send to the host, including any gateway channel prefix. */
  model: string;
  /** Display name with the gateway's `· <route label>` and `· x4.00` removed. */
  name: string;
  /** Gateway channel the id routes through; empty when the id has no prefix. */
  channel: string;
  /** Billing multiplier a gateway appended to the name; empty when none. */
  rate: string;
  reasoning?: {
    efforts?: ReasoningEffort[];
    defaultEffort?: string;
  };
  /** Branding of the provider; presentation only. */
  vendor: Vendor;
}

/** One model, however many services offer it. */
export interface ModelCard {
  /** Stable identity: the normalised model name. */
  key: string;
  name: string;
  vendor: Vendor;
  /** Every route to this model, in catalog order. */
  routes: ModelRoute[];
}

/** Cards grouped by the provider that owns their first route. */
export interface ProviderGroup {
  id: string;
  name: string;
  vendor: Vendor;
  cards: ModelCard[];
}

export interface Vendor {
  label: string;
  icon: string;
  color: string;
  soft: string;
  ink: string;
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
  routes: ModelRoute[];
  cards: ModelCard[];
  providers: ProviderGroup[];
}

/** Framework-agnostic controller: implement a UI against this. */
export interface PickerController {
  getSnapshot(): PickerState;
  subscribe(listener: () => void): () => void;
  load(): void;
  filter(query: string): ModelCard[];
  select(route: ModelRoute, effortId?: string): Promise<{ ok: boolean; error?: any }>;
}

/** Props the DSH slot injects into the React UI. */
export interface PickerProps {
  available: boolean;
  directory: { subscribe(fn: () => void): () => void; getSnapshot(): CatalogState };
  load(): void;
  select(selection: { provider: string; model: string; reasoningEffort?: string }): Promise<{ ok: boolean; error?: any }>;
  locked?: boolean;
}
