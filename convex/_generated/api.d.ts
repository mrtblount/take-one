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
import type * as cutter from "../cutter.js";
import type * as extract from "../extract.js";
import type * as firecrawl from "../firecrawl.js";
import type * as flyers from "../flyers.js";
import type * as functions from "../functions.js";
import type * as hearing from "../hearing.js";
import type * as http from "../http.js";
import type * as legistar from "../legistar.js";
import type * as machines from "../machines.js";
import type * as mcp from "../mcp.js";
import type * as mcp_congress from "../mcp/congress.js";
import type * as mcp_council from "../mcp/council.js";
import type * as mcp_protocol from "../mcp/protocol.js";
import type * as mcp_shapes from "../mcp/shapes.js";
import type * as mcp_tools from "../mcp/tools.js";
import type * as meetings from "../meetings.js";
import type * as mp3 from "../mp3.js";
import type * as pieces from "../pieces.js";
import type * as poles from "../poles.js";
import type * as presence from "../presence.js";
import type * as quotes from "../quotes.js";
import type * as reader_agenda from "../reader/agenda.js";
import type * as reader_announcement from "../reader/announcement.js";
import type * as reader_answers from "../reader/answers.js";
import type * as reader_calls from "../reader/calls.js";
import type * as reader_consent from "../reader/consent.js";
import type * as reader_count from "../reader/count.js";
import type * as reader_decide from "../reader/decide.js";
import type * as reader_index from "../reader/index.js";
import type * as reader_link from "../reader/link.js";
import type * as reader_match from "../reader/match.js";
import type * as reader_names from "../reader/names.js";
import type * as reader_noted from "../reader/noted.js";
import type * as reader_proposal from "../reader/proposal.js";
import type * as reader_read from "../reader/read.js";
import type * as reader_rollcalls from "../reader/rollcalls.js";
import type * as reader_roster from "../reader/roster.js";
import type * as reader_text from "../reader/text.js";
import type * as reader_turns from "../reader/turns.js";
import type * as reader_types from "../reader/types.js";
import type * as reader_unnamed from "../reader/unnamed.js";
import type * as rollcall_bill from "../rollcall/bill.js";
import type * as rollcall_clock from "../rollcall/clock.js";
import type * as rollcall_count from "../rollcall/count.js";
import type * as rollcall_house from "../rollcall/house.js";
import type * as rollcall_index from "../rollcall/index.js";
import type * as rollcall_kinds from "../rollcall/kinds.js";
import type * as rollcall_people from "../rollcall/people.js";
import type * as rollcall_rosters from "../rollcall/rosters.js";
import type * as rollcall_said from "../rollcall/said.js";
import type * as rollcall_seating from "../rollcall/seating.js";
import type * as rollcall_senate from "../rollcall/senate.js";
import type * as rollcall_types from "../rollcall/types.js";
import type * as rollcall_xml from "../rollcall/xml.js";
import type * as seated from "../seated.js";
import type * as sentry from "../sentry.js";
import type * as states from "../states.js";
import type * as tabs from "../tabs.js";
import type * as totals from "../totals.js";
import type * as towns from "../towns.js";
import type * as transcripts from "../transcripts.js";
import type * as uscongress from "../uscongress.js";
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
  cutter: typeof cutter;
  extract: typeof extract;
  firecrawl: typeof firecrawl;
  flyers: typeof flyers;
  functions: typeof functions;
  hearing: typeof hearing;
  http: typeof http;
  legistar: typeof legistar;
  machines: typeof machines;
  mcp: typeof mcp;
  "mcp/congress": typeof mcp_congress;
  "mcp/council": typeof mcp_council;
  "mcp/protocol": typeof mcp_protocol;
  "mcp/shapes": typeof mcp_shapes;
  "mcp/tools": typeof mcp_tools;
  meetings: typeof meetings;
  mp3: typeof mp3;
  pieces: typeof pieces;
  poles: typeof poles;
  presence: typeof presence;
  quotes: typeof quotes;
  "reader/agenda": typeof reader_agenda;
  "reader/announcement": typeof reader_announcement;
  "reader/answers": typeof reader_answers;
  "reader/calls": typeof reader_calls;
  "reader/consent": typeof reader_consent;
  "reader/count": typeof reader_count;
  "reader/decide": typeof reader_decide;
  "reader/index": typeof reader_index;
  "reader/link": typeof reader_link;
  "reader/match": typeof reader_match;
  "reader/names": typeof reader_names;
  "reader/noted": typeof reader_noted;
  "reader/proposal": typeof reader_proposal;
  "reader/read": typeof reader_read;
  "reader/rollcalls": typeof reader_rollcalls;
  "reader/roster": typeof reader_roster;
  "reader/text": typeof reader_text;
  "reader/turns": typeof reader_turns;
  "reader/types": typeof reader_types;
  "reader/unnamed": typeof reader_unnamed;
  "rollcall/bill": typeof rollcall_bill;
  "rollcall/clock": typeof rollcall_clock;
  "rollcall/count": typeof rollcall_count;
  "rollcall/house": typeof rollcall_house;
  "rollcall/index": typeof rollcall_index;
  "rollcall/kinds": typeof rollcall_kinds;
  "rollcall/people": typeof rollcall_people;
  "rollcall/rosters": typeof rollcall_rosters;
  "rollcall/said": typeof rollcall_said;
  "rollcall/seating": typeof rollcall_seating;
  "rollcall/senate": typeof rollcall_senate;
  "rollcall/types": typeof rollcall_types;
  "rollcall/xml": typeof rollcall_xml;
  seated: typeof seated;
  sentry: typeof sentry;
  states: typeof states;
  tabs: typeof tabs;
  totals: typeof totals;
  towns: typeof towns;
  transcripts: typeof transcripts;
  uscongress: typeof uscongress;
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
  actionCache: import("@convex-dev/action-cache/_generated/component.js").ComponentApi<"actionCache">;
};
