// MCP: the record, for an agent. One address, POST /mcp, that Claude, ChatGPT, Cursor or any other
// agent can be pointed at to read what is on the poles, and how Congress voted, without opening the site.
//
// It is open and it only reads. The record is public and nobody signs in here, so there is no consent
// page and no key to hand out. (Convex's own MCP component is for apps where a person approves an agent
// to act on their private data. This app has none.) Like everything else that is open, it has a limit.
//
// This file is the door. The protocol is in mcp/protocol.ts and the tools are listed in mcp/tools.ts.
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { limits, MCP_CALLS_A_MINUTE } from "./counts";
import { answer, VERSIONS, type Server } from "./mcp/protocol";
import { TOOLS } from "./mcp/tools";

const NAME = { name: "take-one", title: "Take One", version: "1.3.0" };

/** What a model is told once, before it picks a tool. */
const INSTRUCTIONS = [
  "Take One is a public record of votes, of two kinds.",
  "City councils: how each member voted, read from the official recording of the meeting, with the member's own voice.",
  "A pole is one city council, a flyer is one decision of a meeting, and a tab is one member's vote on it.",
  "Start with list_poles, then get_meeting for a meeting's decisions, or find_decisions to search every meeting by words.",
  "get_tab gives one member's vote with their words and the audio, and get_member_votes gives one member's votes across meetings.",
  "Council votes were read from the roll call by code, never decided by a model, and checked against the clerk's own record where there is one.",
  "A member's quoted words are one speech model's hearing. A second model hears each quote, and get_tab says where it wrote something else and which of those differences the site marks. Neither is picked: the audio is the record.",
  "Council headlines and summaries are a model's words, kept only after code checked them against the agenda and the recording.",
  "Congress: the roll calls of the U.S. House and Senate, copied from the House Clerk's and the Senate's own published files, last on 2026-12-28. Newer votes are not here.",
  "No model is involved in the Congress record, and it has no audio: the House votes by card, and these are files, not recordings.",
  "Start with congress_votes for the newest votes, a state's members on each, or votes on a subject.",
  "congress_roll_call gives one roll call with its bill, congress_member_votes one member's votes, and congress_members who sits for a state.",
  "Say only what the tools return: a blank council vote means the answer could not be made out, and where a recording and a clerk's record differ, give both.",
  "Pass on the links in the answers so a person can check.",
].join(" ");

// Everything here is public and nothing depends on a browser's cookies, so a page on any site may call it.
// (The protocol's rule about checking Origin protects servers on a person's own machine. This is not one.)
const OPEN = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Retry-After" };

const site = () => env.CONVEX_SITE_URL.replace(/\/+$/, "");
const LONGEST_CALL = 64_000;

/** Every call an agent makes. */
export const post = httpAction(async (ctx, request) => {
  // A call here is a few hundred letters. Anything much longer is not one, and is not read.
  if (Number(request.headers.get("Content-Length") ?? 0) > LONGEST_CALL) return new Response(null, { status: 413, headers: OPEN });
  const text = await request.text();
  if (text.length > LONGEST_CALL) return new Response(null, { status: 413, headers: OPEN });
  const server: Server = {
    info: { ...NAME, websiteUrl: site() },
    instructions: INSTRUCTIONS,
    tools: TOOLS,
    call: async (name, args) => {
      const tool = TOOLS.find((one) => one.name === name);
      if (!tool) throw new Error(`No tool called ${name}.`);
      return await tool.run(ctx, args, site());
    },
    admit: (calls) => admit(ctx, request, calls),
  };
  const { status, body, headers } = await answer(request.headers, text, server).catch((error: unknown) => {
    // Nothing above is meant to throw. If something does, the client still gets an answer it can read.
    console.error("mcp: a call could not be answered", error);
    return { status: 500, body: { jsonrpc: "2.0", error: { code: -32603, message: "Internal error. Try again." } }, headers: undefined };
  });
  if (body === undefined) return new Response(null, { status, headers: { ...OPEN, ...headers } });
  return new Response(JSON.stringify(body), { status, headers: { ...OPEN, ...headers, "Content-Type": "application/json" } });
});

/** Somebody opens the address to see what it is: a person in a browser, or an agent with nothing but a fetch. */
export const guide = httpAction(async (_ctx, request) => {
  // An MCP client asking here for a stream of events is told there is none, in the way the protocol sets out.
  if ((request.headers.get("Accept") ?? "").includes("text/event-stream")) return notHere();
  const address = `${site()}/mcp`;
  const page = [
    "Take One, for agents",
    "",
    "This address is an MCP server (Model Context Protocol, over Streamable HTTP). Point Claude, ChatGPT,",
    "Cursor or any other agent at it to read how city councils and Congress voted, without opening the site:",
    "",
    `  ${address}`,
    "",
    "It only reads, and it needs no sign-in and no key.",
    "",
    "City councils. Take One reads the official recording of a council meeting. A pole is one city",
    "council. A flyer is one decision of a meeting. A tab is one member's vote on that decision, with the",
    "moment in the recording that shows it. Votes are read from the roll call by code, never decided by a",
    "model, and checked against the clerk's own record where there is one. An answer that could not be",
    "made out is left blank, with the reason.",
    "",
    "Congress. The roll calls of the U.S. House and Senate, copied from the House Clerk's and the",
    "Senate's own published files, last on 2026-12-28, and counted against the totals in the same file.",
    "Newer votes are not here. No model is involved, and there is no audio: the House votes by card, and",
    "these are files, not recordings.",
    "Every answer says how far the record goes, and carries the address of the chamber's file.",
    "",
    "The tools:",
    ...TOOLS.map((tool) => `  ${tool.name}: ${tool.title}`),
    "",
    "Without an MCP client it is still one POST of JSON-RPC 2.0. The tools and what each takes:",
    "",
    `  curl -X POST ${address} -H "Content-Type: application/json" \\`,
    `    -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
    "",
    "And a call:",
    "",
    `  curl -X POST ${address} -H "Content-Type: application/json" \\`,
    `    -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_poles","arguments":{}}}'`,
    "",
    `Protocol versions: ${VERSIONS.join(", ")}.`,
    `One address may make ${MCP_CALLS_A_MINUTE} calls a minute.`,
    `The site, for people: ${site()}`,
    "",
  ].join("\n");
  return new Response(page, { status: 200, headers: { ...OPEN, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } });
});

/** A browser asks before it lets a page call from another site. */
export const preflight = httpAction(async (_ctx, request) => {
  const headers = {
    ...OPEN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") ?? "Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name",
    "Access-Control-Max-Age": "86400",
  };
  return new Response(null, { status: 204, headers });
});

/**
 * Some clients look for a sign-in to send their user through before they call. There is none, and
 * "not found" is how they are told. Without this the site's catch-all would answer with the home page.
 */
export const noSignIn = httpAction(async () => {
  const said = { error: "not_found", error_description: "This MCP server is open. It needs no sign-in and no key." };
  return new Response(JSON.stringify(said), { status: 404, headers: { ...OPEN, "Content-Type": "application/json" } });
});

/** There are no sessions to end and no stream of events to open. */
export const noSession = httpAction(async () => notHere());
const notHere = () => new Response(null, { status: 405, headers: { ...OPEN, Allow: "POST" } });

/** Counts calls against the caller's allowance. Null when they may go ahead, else the seconds to wait. */
async function admit(ctx: ActionCtx, request: Request, calls: number): Promise<number | null> {
  const key = await callerKey(ctx, request);
  for (let tries = 1; ; tries++) {
    try {
      const { ok, retryAfter } = await limits.limit(ctx, "mcp", { key, count: calls });
      return ok ? null : Math.max(1, Math.ceil((retryAfter ?? 1000) / 1000));
    } catch (error) {
      // Many calls from one address in the same instant make the counter's write collide. That is the
      // caller the limit is for, so after a few tries it counts as over. Any other failure lets the
      // call through: the limit must not be the reason the record cannot be read.
      if (!/changed while this mutation was being run/i.test(String(error))) {
        console.error("mcp: the limit could not be checked", error);
        return null;
      }
      if (tries === 4) return 1;
      await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
    }
  }
}

/**
 * Who is calling, as the key their calls are counted under: the address they call from, hashed so that
 * the counter holds no address in the clear. (A light cover, not anonymity: there is no secret in the
 * hash.) Callers with no address share one allowance.
 */
async function callerKey(ctx: ActionCtx, request: Request): Promise<string> {
  const ip = await ctx.meta.getRequestMetadata().then(
    (metadata) => metadata.ip,
    () => null,
  );
  // Cloudflare stands in front of every deployment and sets this header itself.
  const address = ip ?? request.headers.get("cf-connecting-ip");
  if (!address) return "anyone";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`take-one:mcp:${block(address)}`));
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** One home or phone is handed a whole block of IPv6 addresses, so those are counted by their first half. */
export function block(address: string): string {
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (v4) return v4[1];
  if (!address.includes(":")) return address;
  const [front, back = ""] = address.toLowerCase().split("::");
  const head = front ? front.split(":") : [];
  const tail = back ? back.split(":") : [];
  const groups = address.includes("::") ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
