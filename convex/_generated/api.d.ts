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
import type * as extract from "../extract.js";
import type * as functions from "../functions.js";
import type * as machines from "../machines.js";
import type * as motion from "../motion.js";
import type * as motions from "../motions.js";
import type * as myFunctions from "../myFunctions.js";
import type * as probe from "../probe.js";
import type * as states from "../states.js";
import type * as transcripts from "../transcripts.js";
import type * as views from "../views.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assemblyai: typeof assemblyai;
  extract: typeof extract;
  functions: typeof functions;
  machines: typeof machines;
  motion: typeof motion;
  motions: typeof motions;
  myFunctions: typeof myFunctions;
  probe: typeof probe;
  states: typeof states;
  transcripts: typeof transcripts;
  views: typeof views;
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
};
