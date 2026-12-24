/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assemblyai from "../assemblyai.js";
import type * as billposter from "../billposter.js";
import type * as checks from "../checks.js";
import type * as corrections from "../corrections.js";
import type * as counts from "../counts.js";
import type * as crons from "../crons.js";
import type * as extract from "../extract.js";
import type * as firecrawl from "../firecrawl.js";
import type * as flyers from "../flyers.js";
import type * as functions from "../functions.js";
import type * as http from "../http.js";
import type * as legistar from "../legistar.js";
import type * as machines from "../machines.js";
import type * as meetings from "../meetings.js";
import type * as poles from "../poles.js";
import type * as presence from "../presence.js";
import type * as reader_index from "../reader/index.js";
import type * as reader_text from "../reader/text.js";
import type * as reader_types from "../reader/types.js";
import type * as sentry from "../sentry.js";
import type * as states from "../states.js";
import type * as tabs from "../tabs.js";
import type * as totals from "../totals.js";
import type * as towns from "../towns.js";
import type * as transcripts from "../transcripts.js";
import type * as views from "../views.js";
import type * as words from "../words.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assemblyai: typeof assemblyai;
  billposter: typeof billposter;
  checks: typeof checks;
  corrections: typeof corrections;
  counts: typeof counts;
  crons: typeof crons;
  extract: typeof extract;
  firecrawl: typeof firecrawl;
  flyers: typeof flyers;
  functions: typeof functions;
  http: typeof http;
  legistar: typeof legistar;
  machines: typeof machines;
  meetings: typeof meetings;
  poles: typeof poles;
  presence: typeof presence;
  "reader/index": typeof reader_index;
  "reader/text": typeof reader_text;
  "reader/types": typeof reader_types;
  sentry: typeof sentry;
  states: typeof states;
  tabs: typeof tabs;
  totals: typeof totals;
  towns: typeof towns;
  transcripts: typeof transcripts;
  views: typeof views;
  words: typeof words;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  stateMachines: import("@convex-dev/state-machines/_generated/component.js").ComponentApi<"stateMachines">;
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
  tornTabs: import("@convex-dev/aggregate/_generated/component.js").ComponentApi<"tornTabs">;
  presence: import("@convex-dev/presence/_generated/component.js").ComponentApi<"presence">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
