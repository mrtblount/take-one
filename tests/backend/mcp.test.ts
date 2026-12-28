// @vitest-environment edge-runtime
//
// The MCP endpoint, asked the way an agent's client asks it: JSON-RPC over HTTP, against a small street
// put up by the app's own functions (seeded.ts). The official client itself is run in mcp-client.test.ts.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { block } from "../../convex/mcp";
import { NEWEST, VERSIONS, WITH_HANDSHAKE, wrongWith } from "../../convex/mcp/protocol";
import { TOOLS } from "../../convex/mcp/tools";
import { BILL_6504, BLANK_WHY, GILMORE_SAID, HEARD_TWO_WAYS, HOUSE_383, inTheFiles, PAVING, seeded, SENATE_340, SITE } from "./seeded";

type Street = Awaited<ReturnType<typeof seeded>>;
type Sent = { status: number; headers: Headers; body: any };

const NAMES = ["list_poles", "get_meeting", "find_decisions", "get_member_votes", "get_tab", "congress_votes", "congress_roll_call", "congress_member_votes", "congress_members"];
const SERVER = { name: "take-one", title: "Take One", version: "1.3.0", websiteUrl: SITE };
const META = {
  "io.modelcontextprotocol/protocolVersion": NEWEST,
  "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};
let addresses = 0;

/** A caller with an address of their own, so one test never spends another's allowance. */
function caller(t: Street["t"], ip = `203.0.113.${++addresses}`) {
  const from = t.withRequestMetadata({ ip });
  let id = 0;
  /** POSTs a body as it is. */
  const send = async (body: unknown, headers: Record<string, string> = {}): Promise<Sent> => {
    const response = await from.fetch("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text === "" ? null : JSON.parse(text) };
  };
  /** One request the way a client with a handshake sends it. */
  const ask = (method: string, params?: unknown, headers?: Record<string, string>) => send({ jsonrpc: "2.0", id: ++id, method, ...(params === undefined ? {} : { params }) }, headers);
  /** One request the way 2026-07-28 sends it: the version in the body, and the body's facts repeated in headers. */
  const askNewest = (method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
    send(
      { jsonrpc: "2.0", id: ++id, method, params: { ...params, _meta: META } },
      { "MCP-Protocol-Version": NEWEST, "Mcp-Method": method, ...(typeof params.name === "string" ? { "Mcp-Name": params.name } : {}), ...headers },
    );
  /** Calls a tool and returns what it came back with. */
  const call = async (name: string, args: unknown = {}) => {
    const { status, body } = await ask("tools/call", { name, arguments: args });
    expect(status).toBe(200);
    expect(body.error).toBeUndefined();
    return body.result as { content: { type: string; text: string }[]; structuredContent?: any; isError: boolean };
  };
  return { send, ask, askNewest, call, get: (headers: Record<string, string> = {}) => from.fetch("/mcp", { method: "GET", headers }) };
}

/**
 * Checks data against a JSON Schema, for the keywords the tools use. Stricter than a client is: a key
 * the schema does not list is a mismatch too, so a tool cannot start returning something it has not described.
 */
function mismatches(value: unknown, schema: any, path = "$"): string[] {
  const types: string[] = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
  if (types.length > 0 && !types.includes(kind) && !(kind === "integer" && types.includes("number"))) return [`${path}: ${kind} is not ${types.join(" or ")}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${path}: ${String(value)} is not one of ${schema.enum.join(", ")}`];
  if (kind === "array") return (value as unknown[]).flatMap((item, at) => mismatches(item, schema.items ?? {}, `${path}[${at}]`));
  if (kind !== "object" || !schema.properties) return [];
  const object = value as Record<string, unknown>;
  return [
    ...(schema.required ?? []).filter((key: string) => !(key in object)).map((key: string) => `${path}.${key}: missing`),
    ...Object.keys(object).filter((key) => !(key in schema.properties)).map((key) => `${path}.${key}: not in the schema`),
    ...Object.entries(object).flatMap(([key, inner]) => (schema.properties[key] ? mismatches(inner, schema.properties[key], `${path}.${key}`) : [])),
  ];
}
const schemaOf = (name: string) => TOOLS.find((tool) => tool.name === name)!.outputSchema;

let street: Street;
beforeAll(async () => {
  process.env.CONVEX_SITE_URL = SITE;
  street = await seeded();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the street the tests ask about", () => {
  it("was compared with the clerk's record the way the app compares", () => {
    // Thirteen tabs have a clerk's vote beside them. One differs: the clerk has Flynn absent.
    expect(street.compared).toEqual({ compared: 13, differ: 1, takenDown: 0 });
  });
});

describe("a client that opens with a handshake", () => {
  it.each(WITH_HANDSHAKE)("is answered in %s, its own version, and can go on to list and call", async (version) => {
    const { send, ask } = caller(street.t);
    const opened = await ask("initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(opened.status).toBe(200);
    expect(opened.headers.get("Content-Type")).toBe("application/json");
    expect(opened.body).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: expect.stringContaining("list_poles") },
    });
    // From here a client names the version in a header. 2025-03-26 had no such header.
    const header: Record<string, string> = version === "2025-03-26" ? {} : { "MCP-Protocol-Version": version };
    const ready = await send({ jsonrpc: "2.0", method: "notifications/initialized" }, header);
    expect([ready.status, ready.body]).toEqual([202, null]);
    const listed = await ask("tools/list", undefined, header);
    expect(listed.body.result.tools.map((tool: any) => tool.name)).toEqual(NAMES);
    const called = await ask("tools/call", { name: "list_poles", arguments: {} }, header);
    expect(called.body.result).toMatchObject({ isError: false, structuredContent: { poles: expect.any(Array) } });
    // Results from before 2026-07-28 carry none of its fields.
    expect(called.body.result.resultType).toBeUndefined();
  });

  it.each(["2024-11-05", NEWEST, "next week", undefined])("is answered in the newest version that has a handshake when it asks for %s", async (version) => {
    const { ask } = caller(street.t);
    const opened = await ask("initialize", { protocolVersion: version, capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(opened.body.result.protocolVersion).toBe("2025-11-25");
  });

  it("is not answered when it sends a notification", async () => {
    const { send } = caller(street.t);
    for (const method of ["notifications/initialized", "notifications/cancelled", "notifications/roots/list_changed"]) {
      const taken = await send({ jsonrpc: "2.0", method, params: {} }, { "MCP-Protocol-Version": "2025-06-18" });
      expect([taken.status, taken.body]).toEqual([202, null]);
    }
    // An answer to a question this server never asks is taken the same way.
    expect((await send({ jsonrpc: "2.0", id: 9, result: {} })).status).toBe(202);
  });

  it("is answered when it pings", async () => {
    const { ask } = caller(street.t);
    expect((await ask("ping")).body).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("is refused when its header names a version nobody speaks here", async () => {
    const { ask } = caller(street.t);
    const refused = await ask("tools/list", undefined, { "MCP-Protocol-Version": "2024-11-05" });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toEqual({ code: -32022, message: "Unsupported protocol version", data: { supported: VERSIONS, requested: "2024-11-05" } });
  });

  it("may send several messages in one POST in 2025-03-26, and in no later version", async () => {
    const { send } = caller(street.t);
    const batch = [
      { jsonrpc: "2.0", id: "a", method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: "b", method: "tools/list" },
      { jsonrpc: "2.0", id: "c", method: "no/such" },
    ];
    const answered = await send(batch);
    expect(answered.status).toBe(200);
    expect(answered.body.map((one: any) => one.id)).toEqual(["a", "b", "c"]);
    expect(answered.body[0].result).toEqual({});
    expect(answered.body[1].result.tools).toHaveLength(9);
    expect(answered.body[2].error.code).toBe(-32601);
    expect((await send([{ jsonrpc: "2.0", method: "notifications/initialized" }])).status).toBe(202);

    for (const refused of [await send(batch, { "MCP-Protocol-Version": "2025-06-18" }), await send([]), await send(Array.from({ length: 21 }, (_, at) => ({ jsonrpc: "2.0", id: at, method: "ping" })))]) {
      expect(refused.status).toBe(400);
      expect(refused.body.error.code).toBe(-32600);
    }
  });
});

describe("the newest version, which has no handshake", () => {
  it("describes itself through server/discover", async () => {
    const { askNewest } = caller(street.t);
    const { status, body } = await askNewest("server/discover");
    expect(status).toBe(200);
    expect(body).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {
        resultType: "complete",
        supportedVersions: ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"],
        capabilities: { tools: { listChanged: false } },
        instructions: expect.stringContaining("list_poles"),
        ttlMs: 300_000,
        cacheScope: "public",
        _meta: { "io.modelcontextprotocol/serverInfo": SERVER },
      },
    });
  });

  it("lists the tools and calls one with nothing before it", async () => {
    const { askNewest } = caller(street.t);
    const listed = (await askNewest("tools/list")).body.result;
    expect(listed).toMatchObject({ resultType: "complete", ttlMs: 300_000, cacheScope: "public", _meta: { "io.modelcontextprotocol/serverInfo": SERVER } });
    expect(listed.tools.map((tool: any) => tool.name)).toEqual(NAMES);

    const called = await askNewest("tools/call", { name: "get_meeting", arguments: { key: "denver-13112" } });
    expect(called.status).toBe(200);
    expect(called.body.result).toMatchObject({ resultType: "complete", isError: false, _meta: { "io.modelcontextprotocol/serverInfo": SERVER } });
    expect(called.body.result.content[0].text).toContain("FAILED: 5 ayes, 8 noes.");
    expect(called.body.result.structuredContent.decisions).toHaveLength(1);
    // Only the lists say how long they stay fresh. An answer about the record does not.
    expect(called.body.result.ttlMs).toBeUndefined();
  });

  it("answers a method it does not have with 404, which is how a client tells it from an older server", async () => {
    const { askNewest } = caller(street.t);
    // `ping` and `initialize` are not part of this version.
    for (const method of ["ping", "resources/list"]) {
      const { status, body } = await askNewest(method);
      expect(status).toBe(404);
      expect(body).toEqual({ jsonrpc: "2.0", id: expect.any(Number), error: { code: -32601, message: `Method not found: ${method}` } });
    }
  });

  it("refuses a request whose headers do not say what its body says", async () => {
    const { askNewest, send } = caller(street.t);
    const cases: [Promise<Sent>, string][] = [
      [askNewest("tools/list", {}, { "Mcp-Method": "tools/call" }), "Mcp-Method is tools/call and the body says tools/list."],
      [askNewest("tools/call", { name: "list_poles", arguments: {} }, { "Mcp-Name": "get_tab" }), "Mcp-Name is get_tab and the body says list_poles."],
      [send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: META } }, { "MCP-Protocol-Version": NEWEST }), "Mcp-Method is missing and the body says tools/list."],
      [send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: META } }, { "Mcp-Method": "tools/list" }), `MCP-Protocol-Version is missing and the body says ${NEWEST}.`],
      [askNewest("tools/list", {}, { "MCP-Protocol-Version": "2025-11-25" }), `MCP-Protocol-Version is 2025-11-25 and the body says ${NEWEST}.`],
    ];
    for (const [sent, why] of cases) {
      const { status, body } = await sent;
      expect(status).toBe(400);
      expect(body.error).toEqual({ code: -32020, message: `Header mismatch: ${why}` });
    }
  });

  it("reads a tool's name from a header sent as base64", async () => {
    const { askNewest } = caller(street.t);
    const called = await askNewest("tools/call", { name: "list_poles", arguments: {} }, { "Mcp-Name": `=?base64?${btoa("list_poles")}?=` });
    expect(called.status).toBe(200);
    expect(called.body.result.isError).toBe(false);
  });

  it("refuses a request that does not carry its version and capabilities", async () => {
    const { send } = caller(street.t);
    const headers = { "MCP-Protocol-Version": NEWEST, "Mcp-Method": "tools/list" };
    for (const params of [undefined, { _meta: { "io.modelcontextprotocol/protocolVersion": NEWEST } }]) {
      const { status, body } = await send({ jsonrpc: "2.0", id: 1, method: "tools/list", params }, headers);
      expect(status).toBe(400);
      expect(body.error.code).toBe(-32602);
    }
  });

  it("names the versions it speaks when asked for one it does not", async () => {
    const { send } = caller(street.t);
    const meta = { ...META, "io.modelcontextprotocol/protocolVersion": "2027-01-01" };
    const { status, body } = await send({ jsonrpc: "2.0", id: 4, method: "tools/list", params: { _meta: meta } }, { "MCP-Protocol-Version": "2027-01-01", "Mcp-Method": "tools/list" });
    expect(status).toBe(400);
    expect(body).toEqual({ jsonrpc: "2.0", id: 4, error: { code: -32022, message: "Unsupported protocol version", data: { supported: VERSIONS, requested: "2027-01-01" } } });
  });
});

describe("tools/list", () => {
  it("lists every tool as read-only, with what it takes and what it gives", async () => {
    const { ask } = caller(street.t);
    const { tools } = (await ask("tools/list", undefined, { "MCP-Protocol-Version": "2025-11-25" })).body.result;
    expect(tools.map((tool: any) => tool.name)).toEqual(NAMES);
    for (const tool of tools) {
      // Only what a client is meant to see: not the function that answers.
      expect(Object.keys(tool).sort()).toEqual(["annotations", "description", "inputSchema", "name", "outputSchema", "title"]);
      expect(tool.description.length).toBeGreaterThan(80);
      expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      expect(tool.outputSchema.type).toBe("object");
      expect(tool.annotations).toEqual({ title: tool.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
    }
  });

  it("leaves out titles and output schemas for 2025-03-26, which has neither", async () => {
    const { ask } = caller(street.t);
    for (const tool of (await ask("tools/list")).body.result.tools) {
      expect(Object.keys(tool).sort()).toEqual(["annotations", "description", "inputSchema", "name"]);
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
  });

  it("has one page, so no cursor is good", async () => {
    const { ask } = caller(street.t);
    expect((await ask("tools/list", { cursor: "next" })).body.error.code).toBe(-32602);
  });
});

describe("what a client can get wrong", () => {
  it("an unknown method", async () => {
    const { ask } = caller(street.t);
    const { status, body } = await ask("resources/list", {}, { "MCP-Protocol-Version": "2025-11-25" });
    expect(status).toBe(200);
    expect(body).toEqual({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found: resources/list" } });
  });

  it("a body that is not JSON", async () => {
    const { send } = caller(street.t);
    const { status, body } = await send("{ not json");
    expect(status).toBe(400);
    expect(body).toEqual({ jsonrpc: "2.0", error: { code: -32700, message: expect.stringContaining("Parse error") } });
  });

  it("JSON that is not a request", async () => {
    const { send } = caller(street.t);
    for (const shape of ["hello", 7, {}, { jsonrpc: "1.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: null, method: "ping" }, { jsonrpc: "2.0", id: { a: 1 }, method: "ping" }, { jsonrpc: "2.0", id: 1 }]) {
      const { status, body } = await send(JSON.stringify(shape));
      expect(status).toBe(400);
      expect(body.error.code).toBe(-32600);
      expect("id" in body).toBe(false);
    }
  });

  it("a body far too long to be a call", async () => {
    const { send } = caller(street.t);
    expect((await send({ jsonrpc: "2.0", id: 1, method: "ping", params: { padding: "x".repeat(70_000) } })).status).toBe(413);
  });

  it("a tool that does not exist, or arguments that are not an object", async () => {
    const { ask } = caller(street.t);
    const unknown = await ask("tools/call", { name: "delete_everything", arguments: {} });
    expect(unknown.body.error).toEqual({ code: -32602, message: `Unknown tool: delete_everything. The tools are: ${NAMES.join(", ")}.` });
    expect((await ask("tools/call", { name: "list_poles", arguments: "none" })).body.error.code).toBe(-32602);
    expect((await ask("tools/call", {})).body.error.code).toBe(-32602);
  });

  it("arguments a tool cannot use, which come back as an answer a model can read and put right", async () => {
    const { call } = caller(street.t);
    const cases: [string, unknown, string][] = [
      ["get_meeting", {}, 'get_meeting needs "key". The meeting\'s key from list_poles, such as denver-13100.'],
      ["get_meeting", { key: 13100 }, '"key" has to be text. The meeting\'s key from list_poles, such as denver-13100.'],
      ["get_meeting", { key: "denver-13100", city: "denver" }, 'get_meeting has no argument called "city". Its arguments are: key.'],
      ["get_meeting", { key: "denver-99999" }, 'No meeting with the key "denver-99999" is on a pole. Call list_poles for the keys of the meetings that are.'],
      ["list_poles", { city: "denver" }, 'list_poles has no argument called "city". It takes no arguments.'],
      ["find_decisions", { query: "a" }, '"query" is too short. The words to look for, between 2 and 80 characters.'],
      ["find_decisions", { query: "x".repeat(81) }, '"query" is too long: at most 80 characters.'],
      ["find_decisions", { query: "raises", limit: 50 }, '"limit" has to be between 1 and 10.'],
      ["find_decisions", { query: "raises", limit: 2.5 }, '"limit" has to be a whole number. The most decisions to return. 5 when left out, 10 at most.'],
      ["get_member_votes", { city: "denver" }, 'get_member_votes needs "member". The member\'s id, last name or whole name, such as Gilmore.'],
      ["get_tab", {}, 'get_tab needs either "tab" (a tab id), or both "decision" (a decision id) and "member" (a member\'s name or id).'],
      ["get_tab", { decision: street.raises }, 'get_tab needs either "tab" (a tab id), or both "decision" (a decision id) and "member" (a member\'s name or id).'],
    ];
    for (const [name, args, why] of cases) {
      const result = await call(name, args);
      expect(result).toEqual({ content: [{ type: "text", text: why }], isError: true });
    }
  });
});

describe("opening the address without a call", () => {
  it("GET says in plain words what it is, what the tools are, and that it only reads and needs no sign-in", async () => {
    const response = await caller(street.t).get({ Accept: "text/html,application/xhtml+xml" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const page = await response.text();
    expect(page).toContain("This address is an MCP server");
    expect(page).toContain(`${SITE}/mcp`);
    expect(page).toContain("It only reads, and it needs no sign-in and no key.");
    for (const tool of TOOLS) expect(page).toContain(`  ${tool.name}: ${tool.title}`);
    expect(page).toContain(`Protocol versions: ${VERSIONS.join(", ")}.`);
    expect(page).toContain("One address may make 120 calls a minute.");
  });

  it("GET tells a client that wants a stream of events that there is none", async () => {
    const response = await caller(street.t).get({ Accept: "text/event-stream" });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
    expect(await response.text()).toBe("");
  });

  it("OPTIONS lets a page on any site call, with the headers it asks for", async () => {
    const asked = await street.t.fetch("/mcp", {
      method: "OPTIONS",
      headers: { Origin: "https://claude.ai", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type, mcp-protocol-version, mcp-method, mcp-name" },
    });
    expect(asked.status).toBe(204);
    expect(asked.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(asked.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(asked.headers.get("Access-Control-Allow-Headers")).toBe("content-type, mcp-protocol-version, mcp-method, mcp-name");
    const plain = await street.t.fetch("/mcp", { method: "OPTIONS" });
    expect(plain.headers.get("Access-Control-Allow-Headers")).toContain("MCP-Protocol-Version");
    // And the answers themselves can be read from any site.
    const { headers } = await caller(street.t).ask("ping");
    expect(headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("DELETE has no session to end", async () => {
    expect((await street.t.fetch("/mcp", { method: "DELETE" })).status).toBe(405);
  });

  it("a client looking for a sign-in is told there is none, and not handed the site's home page", async () => {
    for (const path of [
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-authorization-server",
      "/.well-known/oauth-authorization-server/mcp",
      "/.well-known/openid-configuration",
      "/.well-known/openid-configuration/mcp",
    ]) {
      const response = await street.t.fetch(path, { method: "GET" });
      expect(response.status).toBe(404);
      expect(response.headers.get("Content-Type")).toBe("application/json");
      expect(await response.json()).toEqual({ error: "not_found", error_description: "This MCP server is open. It needs no sign-in and no key." });
    }
  });
});

describe("list_poles", () => {
  it("gives each city its pole and its meetings, newest first, and says when a meeting is still going up", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("list_poles");
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({
      poles: [
        {
          city: "denver",
          name: "Denver",
          state: "CO",
          meetings: [
            {
              key: "denver-13100", date: "2026-12-14", title: "City Council", decisions: 2, status: "posted",
              lead: { headline: "Raises for the mayor's appointees", result: "ORDERED PUBLISHED", ayes: 7, noes: 5 },
              url: `${SITE}/pole/denver-13100`,
            },
            {
              // The fee bill was taken down, so one decision is left.
              key: "denver-13112", date: "2026-12-07", title: "City Council", decisions: 1, status: "posted",
              lead: { headline: "A bill for an ordinance amending the zoning code to allow accessory dwelling units.", result: "FAILED", ayes: 5, noes: 8 },
              url: `${SITE}/pole/denver-13112`,
            },
          ],
        },
        {
          city: "pittsburgh",
          name: "Pittsburgh",
          state: "PA",
          meetings: [{ key: "pittsburgh-12187", date: "2026-12-09", title: "City Council", decisions: 0, status: "cutting", lead: null, url: `${SITE}/pole/pittsburgh-12187` }],
        },
      ],
    });
    const [{ text }] = content;
    expect(text).toContain("2 city councils have a pole.");
    expect(text).toContain("2026-12-14 City Council: 2 decisions. Meeting key: denver-13100.");
    expect(text).toContain("At the top: “Raises for the mayor's appointees”, ORDERED PUBLISHED, 7 ayes to 5 noes.");
    expect(text).toContain("2026-12-09 City Council: still going up (cutting), so not counted yet.");
    expect(mismatches(structuredContent, schemaOf("list_poles"))).toEqual([]);
  });
});

describe("get_meeting", () => {
  it("gives a meeting's decisions in the order they hang, with the count and every member's vote", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("get_meeting", { key: "denver-13100" });
    expect(isError).toBe(false);
    expect(structuredContent.meeting).toEqual({
      key: "denver-13100", city: "Denver", cityId: "denver", council: "City Council", seats: 13, date: "2026-12-14", title: "City Council", status: "posted",
      url: `${SITE}/pole/denver-13100`,
      clerkRecordUrl: "https://denver.legistar.com/MeetingDetail.aspx?LEGID=13100",
      recordingUrl: "https://denver.granicus.com/player/clip/20606",
    });
    expect(structuredContent.members).toHaveLength(13);
    expect(structuredContent.members).toContainEqual({ id: "gilmore", name: "Stacie Gilmore" });
    expect(structuredContent.decisions).toEqual([
      {
        id: street.raises,
        url: `${SITE}/pole/denver-13100#${street.raises}`,
        headline: "Raises for the mayor's appointees",
        summary: "Raises pay for appointed city officers.",
        stage: "First reading",
        fileNumber: "26-1762",
        together: null,
        // Seven ayes were heard and the clerk announced eight: the eighth answer could not be made out.
        result: { word: "ORDERED PUBLISHED", passed: true, motion: null, ayes: 7, noes: 5, absent: 0, abstain: 0, notMadeOut: 1, announcedAyes: 8 },
        votes: {
          aye: ["Flynn", "Hinds", "Kashmann", "Sandoval", "Sawyer", "Watson", "Romero Campbell"],
          no: ["Alvidrez", "Gilmore", "Gonzales-Gutierrez", "Lewis", "Mejía"],
          absent: [], abstain: [], excused: [], recused: [],
        },
        blank: [{ member: "Torres", why: BLANK_WHY }],
        quoted: ["Gilmore"],
        flagged: false,
        clerkRecord: { votesCompared: 12, differ: [{ member: "Flynn", recording: "aye", clerk: "absent" }] },
      },
      {
        id: street.consent,
        url: `${SITE}/pole/denver-13100#${street.consent}`,
        headline: "3 items passed in one vote",
        summary: null,
        stage: null,
        fileNumber: null,
        together: {
          count: 3,
          items: [
            { fileNumber: "26-1801", title: "A resolution approving a proposed Agreement between the City and County of Denver and Acme Paving, Inc. to resurface…" },
            { fileNumber: "26-1802", title: "A resolution approving a proposed Second Amendatory Agreement for library roof repairs." },
            { fileNumber: "26-1803", title: "A resolution approving the purchase of snow removal equipment." },
          ],
        },
        result: { word: "ADOPTED", passed: true, motion: null, ayes: 13, noes: 0, absent: 0, abstain: 0, notMadeOut: 0, announcedAyes: 13 },
        votes: {
          aye: ["Flynn", "Hinds", "Kashmann", "Torres", "Alvidrez", "Gilmore", "Gonzales-Gutierrez", "Lewis", "Mejía", "Sandoval", "Sawyer", "Watson", "Romero Campbell"],
          no: [], absent: [], abstain: [], excused: [], recused: [],
        },
        blank: [],
        quoted: [],
        flagged: false,
        clerkRecord: { votesCompared: 0, differ: [] },
      },
    ]);
    expect(structuredContent.offThePole).toEqual([]);
    expect(structuredContent.clerkRecord).toEqual({ decisionsCompared: 1, votesCompared: 12, votesThatDiffer: 1 });
    // A long title is only ever cut, and marked as cut: every word left is the clerk's.
    const [paving] = structuredContent.decisions[1].together.items;
    expect(PAVING.startsWith(paving.title.slice(0, -1))).toBe(true);

    const [{ text }] = content;
    for (const line of [
      "Denver City Council, 2026-12-14 (City Council). 2 decisions on the pole, the most divided first.",
      "Compared with the clerk's own record: 1 of 2 decisions, 12 votes, 1 differs.",
      "1. “Raises for the mayor's appointees” (File 26-1762)",
      "  ORDERED PUBLISHED: 7 ayes, 5 noes, 1 answer not made out. The clerk announced 8 ayes.",
      "  Votes. aye: Flynn, Hinds, Kashmann, Sandoval, Sawyer, Watson, Romero Campbell. no: Alvidrez, Gilmore, Gonzales-Gutierrez, Lewis, Mejía.",
      `  Blank, nothing is claimed for Torres: ${BLANK_WHY}`,
      "  Their own words are on the tab of: Gilmore.",
      "  Clerk's record: 12 votes compared. They differ for Flynn (recording: aye, clerk's record: absent).",
      "  3 items decided on this one roll call:",
      "  Not compared with a clerk's record.",
      `  Decision id: ${street.raises}. Flyer: ${SITE}/pole/denver-13100#${street.raises}`,
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    expect(mismatches(structuredContent, schemaOf("get_meeting"))).toEqual([]);
  });

  it("lists a decision that was taken down apart, with the reason, and claims nothing about it", async () => {
    const { content, structuredContent } = await caller(street.t).call("get_meeting", { key: "denver-13112" });
    expect(structuredContent.decisions.map((one: any) => [one.headline, one.result.word, one.result.passed])).toEqual([
      ["A bill for an ordinance amending the zoning code to allow accessory dwelling units.", "FAILED", false],
    ]);
    expect(structuredContent.offThePole).toEqual([
      { fileNumber: "26-1700", title: "A bill for an ordinance setting permit fees for sidewalk cafes.", reasons: ["The clerk's record says “Not Adopted” for File 26-1700."] },
    ]);
    expect(structuredContent.clerkRecord).toEqual({ decisionsCompared: 0, votesCompared: 0, votesThatDiffer: 0 });
    const [{ text }] = content;
    expect(text).toContain("No vote of this meeting has been compared with a clerk's record.");
    expect(text).toContain("Not on the pole. Nothing is claimed about these:\n  “A bill for an ordinance setting permit fees for sidewalk cafes.” (File 26-1700): The clerk's record says “Not Adopted” for File 26-1700.");
    // Its votes are nowhere in the answer.
    expect(JSON.stringify(structuredContent)).not.toContain(street.fees);
    expect(mismatches(structuredContent, schemaOf("get_meeting"))).toEqual([]);
  });

  it("says when a meeting is still going up", async () => {
    const { content, structuredContent } = await caller(street.t).call("get_meeting", { key: "pittsburgh-12187" });
    expect(structuredContent.meeting).toMatchObject({ city: "Pittsburgh", seats: 9, status: "cutting" });
    expect(structuredContent.decisions).toHaveLength(1);
    expect(structuredContent.decisions[0].votes).toMatchObject({ aye: ["Charland", "Gross", "Lavelle", "Mosley", "Salinetro", "Strassburger", "Warwick", "Wilson"], no: ["Coghill"] });
    expect(content[0].text).toContain("Still going up (cutting): only some decisions are here yet.");
  });
});

describe("find_decisions", () => {
  it("finds a decision by a word on it, with the meeting it is from and how each member voted", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("find_decisions", { query: " raises " });
    expect(isError).toBe(false);
    expect(structuredContent.query).toBe("raises");
    expect(structuredContent.decisions).toHaveLength(1);
    expect(structuredContent.decisions[0]).toMatchObject({
      meeting: { key: "denver-13100", city: "Denver", council: "City Council", date: "2026-12-14", clerkRecordUrl: "https://denver.legistar.com/MeetingDetail.aspx?LEGID=13100" },
      id: street.raises,
      url: `${SITE}/pole/denver-13100#${street.raises}`,
      headline: "Raises for the mayor's appointees",
      result: { word: "ORDERED PUBLISHED", ayes: 7, noes: 5, notMadeOut: 1 },
      blank: [{ member: "Torres", why: BLANK_WHY }],
      quoted: ["Gilmore"],
    });
    expect(content[0].text).toContain("1 decision has the words “raises”.");
    expect(content[0].text).toContain("1. Denver City Council, 2026-12-14 (meeting key denver-13100)");
    expect(mismatches(structuredContent, schemaOf("find_decisions"))).toEqual([]);
  });

  it("finds an item that was passed with others, by the clerk's title or its file number, and lists only that item", async () => {
    const { call } = caller(street.t);
    for (const query of ["paving", "26-1801"]) {
      const { content, structuredContent } = await call("find_decisions", { query });
      expect(structuredContent.decisions.map((one: any) => one.id)).toEqual([street.consent]);
      expect(structuredContent.decisions[0]).toMatchObject({ headline: "3 items passed in one vote", fileNumber: null });
      expect(structuredContent.decisions[0].together).toEqual({
        count: 3,
        items: [{ fileNumber: "26-1801", title: "A resolution approving a proposed Agreement between the City and County of Denver and Acme Paving, Inc. to resurface…" }],
      });
      expect(content[0].text).toContain("3 items decided on this one roll call. The 1 with the searched words:");
      expect(mismatches(structuredContent, schemaOf("find_decisions"))).toEqual([]);
    }
  });

  it("looks on every pole, and returns no more than it is asked for", async () => {
    const { call } = caller(street.t);
    const everywhere = (await call("find_decisions", { query: "ordinance resolution" })).structuredContent.decisions;
    expect(everywhere.map((one: any) => one.meeting.key).sort()).toEqual(["denver-13100", "denver-13100", "denver-13112", "pittsburgh-12187"]);
    expect((await call("find_decisions", { query: "ordinance resolution", limit: 2 })).structuredContent.decisions).toHaveLength(2);
  });

  it("does not find a decision that was taken down", async () => {
    // "sidewalk" is only in the title of the fee bill, which the clerk's record says was not adopted.
    const { content, structuredContent, isError } = await caller(street.t).call("find_decisions", { query: "sidewalk cafes" });
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({ query: "sidewalk cafes", decisions: [] });
    expect(content[0].text).toContain("No decision on any pole has the words “sidewalk cafes”.");
  });
});

describe("get_member_votes", () => {
  it("gives one member's votes across their council's meetings, newest first, with what they said", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("get_member_votes", { city: "Denver", member: "Gilmore" });
    expect(isError).toBe(false);
    const gilmore = await street.tabOf(street.raises, "gilmore");
    expect(structuredContent).toMatchObject({
      member: { id: "gilmore", name: "Stacie Gilmore", city: "Denver", council: "City Council" },
      meetings: 2,
      total: 3,
      tally: { aye: 2, no: 1, absent: 0, abstain: 0, excused: 0, recused: 0, blank: 0 },
    });
    expect(structuredContent.votes).toEqual([
      {
        decision: street.raises, headline: "Raises for the mayor's appointees", meeting: "denver-13100", date: "2026-12-14", result: "ORDERED PUBLISHED", motion: null, ayes: 7, noes: 5,
        vote: "no", blank: null, said: GILMORE_SAID, clerkDiffers: null, tab: gilmore._id, url: `${SITE}/t/${gilmore._id}`,
      },
      expect.objectContaining({ decision: street.consent, vote: "aye", said: null, date: "2026-12-14" }),
      expect.objectContaining({ decision: street.zoning, vote: "aye", said: null, date: "2026-12-07", result: "FAILED" }),
    ]);
    const [{ text }] = content;
    expect(text).toContain("Stacie Gilmore, Denver City Council: 3 decisions on the pole from 2 finished meetings.");
    expect(text).toContain("In all: 2 aye, 1 no.");
    expect(text).toContain(`Their words, as a speech model heard them: “${GILMORE_SAID}”`);
    expect(mismatches(structuredContent, schemaOf("get_member_votes"))).toEqual([]);
  });

  it("keeps a blank vote blank, with its reason, and says what the clerk's record has where it differs", async () => {
    const { call } = caller(street.t);
    const torres = await call("get_member_votes", { city: "denver", member: "Councilmember Torres", limit: 2 });
    expect(torres.structuredContent).toMatchObject({ total: 3, tally: { aye: 1, no: 1, blank: 1 } });
    expect(torres.structuredContent.votes).toHaveLength(2);
    // The clerk's record has a vote for Torres. The tab stays blank: there is nothing heard to set beside it.
    expect(torres.structuredContent.votes[0]).toMatchObject({ decision: street.raises, vote: null, blank: BLANK_WHY, said: null, clerkDiffers: null });
    expect(torres.content[0].text).toContain(`blank, nothing is claimed. ${BLANK_WHY}`);
    expect(torres.content[0].text).toContain('The first 2 are below. Ask for more with "limit".');
    expect(mismatches(torres.structuredContent, schemaOf("get_member_votes"))).toEqual([]);

    const flynn = await call("get_member_votes", { city: "denver", member: "flynn" });
    expect(flynn.structuredContent.votes[0]).toMatchObject({ decision: street.raises, vote: "aye", clerkDiffers: "absent" });
    expect(flynn.content[0].text).toContain("The clerk's own record has absent. Both are shown: the app does not pick one.");
  });

  it("knows a member by id, last name or whole name, with or without accents", async () => {
    const { call } = caller(street.t);
    for (const member of ["mejia", "Mejía", "MELISSA MEJIA", "Council member Mejia", "romero-campbell", "Romero Campbell"]) {
      const { structuredContent, isError } = await call("get_member_votes", { city: "denver", member });
      expect(isError).toBe(false);
      expect(structuredContent.member.id).toBe(member.toLowerCase().includes("romero") ? "romero-campbell" : "mejia");
    }
  });

  it("knows a city by its id or its name, with or without more after it", async () => {
    const { call } = caller(street.t);
    for (const city of ["denver", "Denver", "DENVER", "Denver, CO", "Denver City Council"]) {
      expect((await call("get_member_votes", { city, member: "gilmore" })).structuredContent.member).toMatchObject({ id: "gilmore", city: "Denver" });
    }
  });

  it("counts only finished meetings", async () => {
    const { content, structuredContent } = await caller(street.t).call("get_member_votes", { city: "pittsburgh", member: "Coghill" });
    expect(structuredContent).toMatchObject({ member: { id: "coghill", city: "Pittsburgh" }, meetings: 0, total: 0, votes: [] });
    expect(content[0].text).toBe("Anthony Coghill, Pittsburgh City Council: 0 decisions on the pole from 0 finished meetings.");
  });

  it("says who the members are when a name fits nobody, or more than one", async () => {
    const { call } = caller(street.t);
    for (const member of ["Smith", "Amanda"]) {
      const result = await call("get_member_votes", { city: "denver", member });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
      expect(result.content[0].text).toContain(`No one member of the Denver City Council matches "${member}". Its members are: Flor Alvidrez (alvidrez), Kevin Flynn (flynn)`);
      expect(result.content[0].text).toContain("Amanda Sandoval (sandoval), Amanda Sawyer (sawyer)");
    }
    const nowhere = await call("get_member_votes", { city: "Springfield", member: "Gilmore" });
    expect(nowhere).toEqual({ content: [{ type: "text", text: 'There is no council for "Springfield" here. The cities are: Denver (denver), Pittsburgh (pittsburgh).' }], isError: true });
  });
});

describe("get_tab", () => {
  it("gives one member's vote on one decision with how it was settled, their words, the clip and where to check", async () => {
    const { call } = caller(street.t);
    const gilmore = await street.tabOf(street.raises, "gilmore");
    const { content, structuredContent, isError } = await call("get_tab", { decision: street.raises, member: "Gilmore" });
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({
      tab: gilmore._id,
      member: { id: "gilmore", name: "Stacie Gilmore", city: "Denver", council: "City Council" },
      meeting: { key: "denver-13100", date: "2026-12-14", title: "City Council", clerkRecordUrl: "https://denver.legistar.com/MeetingDetail.aspx?LEGID=13100" },
      decision: {
        id: street.raises,
        headline: "Raises for the mayor's appointees",
        summary: "Raises pay for appointed city officers.",
        fileNumber: "26-1762",
        clerkTitle: "A bill for an ordinance concerning the salaries of appointed Charter officers, with a one-time adjustment effective January 1, 2027.",
        result: { word: "ORDERED PUBLISHED", passed: true, motion: null, ayes: 7, noes: 5, absent: 0, abstain: 0, notMadeOut: 1, announcedAyes: 8 },
        flagged: false,
        url: `${SITE}/pole/denver-13100#${street.raises}`,
      },
      vote: "no",
      blank: null,
      settledBy: "heard",
      settled: "Heard: the member's answer, right after the clerk called their name.",
      answer: { heard: "Nay.", calledAs: "Gilmore", saidBy: "member" },
      quote: GILMORE_SAID,
      quoteHeardAgain: null,
      audio: { url: expect.stringMatching(/^https:\/\/.+\/api\/storage\//), seconds: 12.3 },
      listenUrl: expect.stringMatching(/^https:\/\/denver\.granicus\.com\/player\/clip\/20606\?entrytime=\d+$/),
      shareUrl: `${SITE}/t/${gilmore._id}`,
      clerk: { vote: "no", agrees: true },
      note: null,
    });
    // The quote is the transcript's own words, as the tab stores them.
    expect(structuredContent.quote).toBe(gilmore.remark?.text);
    const [{ text }] = content;
    for (const line of [
      "Stacie Gilmore, Denver City Council, 2026-12-14.",
      "Decision: “Raises for the mayor's appointees” (File 26-1762). ORDERED PUBLISHED: 7 ayes, 5 noes, 1 answer not made out. The clerk announced 8 ayes.",
      "Vote: no.",
      "How it was settled. Heard: the member's answer, right after the clerk called their name.",
      "In the roll call the clerk called “Gilmore”. The answer, as a speech model wrote it: “Nay.”",
      `Their words, as a speech model heard them: “${GILMORE_SAID}”`,
      "No second speech model has heard these words yet.",
      "The clerk's own record has no, which agrees.",
      `Share page: ${SITE}/t/${gilmore._id}`,
      `The flyer: ${SITE}/pole/denver-13100#${street.raises}`,
    ]) {
      expect(text.split("\n")).toContain(line);
    }
    expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);

    // The same tab by its id, as in a share link.
    expect((await call("get_tab", { tab: gilmore._id })).structuredContent).toEqual(structuredContent);
  });

  it("claims nothing on a blank tab: no vote, no answer, no audio, only the reason and where to listen", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("get_tab", { decision: street.raises, member: "torres" });
    expect(isError).toBe(false);
    expect(structuredContent).toMatchObject({
      member: { id: "torres" },
      vote: null,
      blank: BLANK_WHY,
      settledBy: null,
      settled: null,
      answer: null,
      quote: null,
      audio: null,
      listenUrl: expect.stringContaining("entrytime="),
      // The clerk's record has a vote for them. A blank is not filled from it: the record is the answer key.
      clerk: { vote: null, agrees: null },
    });
    const [{ text }] = content;
    expect(text).toContain(`Vote: blank. Nothing is claimed for this member. ${BLANK_WHY}`);
    expect(text).toContain("There is no audio clip for this tab.");
    expect(text.split("\n")).toContain("Not compared with a clerk's record: a blank tab has nothing to compare.");
    expect(text).not.toContain("The clerk's own record has");
    // What a speech model wrote down for the unclear answer is not passed on.
    expect(text).not.toContain("as a speech model wrote it");
    expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);
  });

  it("gives both votes where the recording and the clerk's record differ, and the note when two speech models disagreed", async () => {
    const { call } = caller(street.t);
    const flynn = await call("get_tab", { decision: street.raises, member: "Kevin Flynn" });
    expect(flynn.structuredContent).toMatchObject({ vote: "aye", clerk: { vote: "absent", agrees: false } });
    expect(flynn.content[0].text).toContain("The clerk's own record has absent, which differs. Both are shown: the app does not pick one.");

    const watson = await call("get_tab", { decision: street.raises, member: "watson" });
    expect(watson.structuredContent.note).toBe(HEARD_TWO_WAYS);
    expect(watson.content[0].text.split("\n")).toContain(HEARD_TWO_WAYS);
  });

  it("gives both hearings where a second speech model wrote another word, and picks neither", async () => {
    const { t, raises, tabOf } = await seeded();
    const gilmore = await tabOf(raises, "gilmore");
    const heardAgain = (differences: { at: number; words: number; heard: string; marked?: boolean }[], apart = false) =>
      t.run((ctx) => ctx.db.patch(gilmore._id, { remark: { ...gilmore.remark!, heardAgain: { model: "elevenlabs/scribe-v2", listens: ["what it wrote"], differences, apart } } }));
    const { call } = caller(t);
    const lines = async () => {
      const { content, structuredContent } = await call("get_tab", { tab: gilmore._id });
      expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);
      // The quote is the first model's words whatever the second wrote.
      expect(structuredContent.quote).toBe(GILMORE_SAID);
      const said = content[0].text.split("\n");
      const from = said.indexOf(`Their words, as a speech model heard them: “${GILMORE_SAID}”`);
      return { said, after: (count: number) => said.slice(from + 1, from + 1 + count), heard: structuredContent.quoteHeardAgain };
    };

    await heardAgain([]);
    const same = await lines();
    expect(same.heard).toEqual({ same: true, apart: false, differences: [] });
    expect(same.said).toContain("A second speech model wrote the same words.");

    // One word changed, one word added before "increase", and nothing written for the last word.
    await heardAgain([{ at: 14, words: 1, heard: "growth", marked: true }, { at: 15, words: 0, heard: "big", marked: true }, { at: 17, words: 1, heard: "", marked: true }]);
    const differs = await lines();
    expect(differs.heard).toEqual({
      same: false,
      apart: false,
      differences: [{ at: 14, printed: "gross", heard: "growth", marked: true }, { at: 15, printed: "", heard: "big", marked: true }, { at: 17, printed: "salary.", heard: "", marked: true }],
    });
    expect(differs.after(4)).toEqual([
      "Where these words have “gross”, a second speech model wrote “growth”.",
      "After “gross”, a second speech model also wrote “big”.",
      "A second speech model wrote nothing for “salary.”.",
      "The words given are the first model's. Neither is picked: the audio is the record.",
    ]);

    await heardAgain([], true);
    const apart = await lines();
    expect(apart.heard).toEqual({ same: false, apart: true, differences: [] });
    expect(apart.said).toContain("A second speech model wrote this passage differently, in too many places to set side by side. Neither is picked: the audio is the record.");
  });

  it("gives every difference, and says which of them the site marks", async () => {
    const { t, raises, tabOf } = await seeded();
    const gilmore = await tabOf(raises, "gilmore");
    const heardAgain = (differences: { at: number; words: number; heard: string; marked?: boolean }[]) =>
      t.run((ctx) => ctx.db.patch(gilmore._id, { remark: { ...gilmore.remark!, heardAgain: { model: "elevenlabs/scribe-v2", listens: ["what it wrote"], differences, apart: false } } }));
    const { call } = caller(t);
    const lines = async () => {
      const { content, structuredContent } = await call("get_tab", { tab: gilmore._id });
      expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);
      const said = content[0].text.split("\n");
      const from = said.indexOf(`Their words, as a speech model heard them: “${GILMORE_SAID}”`);
      return { after: (count: number) => said.slice(from + 1, from + 1 + count), heard: structuredContent.quoteHeardAgain };
    };
    expect(GILMORE_SAID.split(" ").slice(4, 6)).toEqual(["and", "I'm"]);

    // "and" said twice, "growth" for "gross", and nothing written for "of".
    const smaller = [{ at: 5, words: 0, heard: "and", marked: false }, { at: 16, words: 1, heard: "", marked: false }];
    await heardAgain([smaller[0], { at: 14, words: 1, heard: "growth", marked: true }, smaller[1]]);
    const mixed = await lines();
    expect(mixed.heard).toEqual({
      same: false,
      apart: false,
      differences: [{ at: 5, printed: "", heard: "and", marked: false }, { at: 14, printed: "gross", heard: "growth", marked: true }, { at: 16, printed: "of", heard: "", marked: false }],
    });
    expect(mixed.after(3)).toEqual([
      "Where these words have “gross”, a second speech model wrote “growth”.",
      "Smaller differences are kept and not marked on the site (a word said twice, a false start, a small word such as “a” for “an”): “and” also written after “and”; nothing written for “of”.",
      "The words given are the first model's. Neither is picked: the audio is the record.",
    ]);

    // Only smaller differences: all of them are given, none is marked, and it is not the same words.
    await heardAgain(smaller);
    const small = await lines();
    expect(small.heard).toEqual({ same: false, apart: false, differences: [{ at: 5, printed: "", heard: "and", marked: false }, { at: 16, printed: "of", heard: "", marked: false }] });
    expect(small.after(2)).toEqual([
      "A second speech model wrote no different word of substance.",
      "Smaller differences are kept and not marked on the site (a word said twice, a false start, a small word such as “a” for “an”): “and” also written after “and”; nothing written for “of”.",
    ]);

    // A difference kept before marks were weighed says nothing about its mark: it is given as marked.
    await heardAgain([{ at: 14, words: 1, heard: "growth" }]);
    expect((await lines()).heard).toEqual({ same: false, apart: false, differences: [{ at: 14, printed: "gross", heard: "growth", marked: true }] });
  });

  it("says nothing about a second hearing on a tab that prints no words", async () => {
    const { content, structuredContent } = await caller(street.t).call("get_tab", { decision: street.raises, member: "Kevin Flynn" });
    expect(structuredContent).toMatchObject({ quote: null, quoteHeardAgain: null });
    expect(content[0].text).not.toContain("second speech model");
  });

  it("says how a vote was settled when it was not simply heard", async () => {
    // Three ways the reader settles a vote, written onto three of Pittsburgh's tabs as the reader would store them.
    const { t, bridge, tabOf } = await seeded();
    const [charland, gross, lavelle] = [await tabOf(bridge, "charland"), await tabOf(bridge, "gross"), await tabOf(bridge, "lavelle")];
    await t.run(async (ctx) => {
      // The answer had no word in it, and only an aye makes the clerk's count.
      await ctx.db.patch(charland._id, { settledBy: "count", answer: { ...charland.answer!, heard: "" } });
      // The clerk read out how this member votes, without calling their name.
      await ctx.db.patch(gross._id, { settledBy: "exception", answer: { ...gross.answer!, heard: "Councilwoman Gross votes aye.", calledAs: "", saidBy: "clerk" } });
      // The clerk never called this member: they were away, and there is no moment to play.
      await ctx.db.patch(lavelle._id, { vote: "absent", settledBy: "not-called", answer: null, clip: null });
    });
    const { call } = caller(t);
    const counted = await call("get_tab", { tab: charland._id });
    expect(counted.structuredContent).toMatchObject({ vote: "aye", settledBy: "count", settled: "Count: the answer was not clear, and only this vote makes the count the clerk announced.", answer: { heard: "", calledAs: "Charland" } });
    expect(counted.content[0].text.split("\n")).toContain("In the roll call the clerk called “Charland”. No word of an answer was made out.");

    const excepted = await call("get_tab", { tab: gross._id });
    expect(excepted.structuredContent).toMatchObject({ settledBy: "exception", settled: "Exception: the member, or the clerk for them, said they vote differently on this item.", answer: { saidBy: "clerk" } });
    expect(excepted.content[0].text.split("\n")).toContain("What was said, as a speech model wrote it: “Councilwoman Gross votes aye.” The clerk said it for them.");

    const away = await call("get_tab", { tab: lavelle._id });
    expect(away.structuredContent).toMatchObject({ vote: "absent", settledBy: "not-called", settled: "Not called: the clerk did not call this member in the roll call, so they were away.", answer: null, audio: null });
    expect(away.content[0].text).toContain("There is no audio clip for this tab.");
    for (const { structuredContent } of [counted, excepted, away]) expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);
  });

  it("says why a member is absent whom the clerk called once and not again", async () => {
    const { t, bridge, tabOf } = await seeded();
    const [charland, gross] = [await tabOf(bridge, "charland"), await tabOf(bridge, "gross")];
    const WHY = "The clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them again in any later roll call of the meeting.";
    // As the reader stores it: the name was called, no word of an answer, and the reader's reason.
    await t.run((ctx) => ctx.db.patch(charland._id, { vote: "absent", settledBy: "not-called-again", settledWhy: WHY, answer: { ...charland.answer!, heard: "" } }));
    const { call } = caller(t);
    const away = await call("get_tab", { tab: charland._id });
    expect(away.structuredContent).toMatchObject({
      vote: "absent",
      settledBy: "not-called-again",
      settled: "Not called again: the clerk called this member and no answer came. The count the clerk announced is complete without them, and the clerk did not call them in any later roll call of the meeting, so they were away.",
      answer: { heard: "", calledAs: "Charland" },
    });
    expect(mismatches(away.structuredContent, schemaOf("get_tab"))).toEqual([]);
    // A tab stored before there was such a value has no reason on it, and says what it always said.
    const heard = await call("get_tab", { tab: gross._id });
    expect(heard.structuredContent).toMatchObject({ settledBy: "heard", settled: "Heard: the member's answer, right after the clerk called their name." });
  });

  it("gives no single file or title for items that were passed together", async () => {
    const { structuredContent } = await caller(street.t).call("get_tab", { decision: street.consent, member: "sawyer" });
    expect(structuredContent).toMatchObject({ vote: "aye", quote: null, decision: { headline: "3 items passed in one vote", fileNumber: null, clerkTitle: null } });
    expect(mismatches(structuredContent, schemaOf("get_tab"))).toEqual([]);
  });

  it("gives no tab from a decision that was taken down, and says why", async () => {
    const { call } = caller(street.t);
    const why = "That decision was taken down from the pole. The clerk's record says “Not Adopted” for File 26-1700. Nothing is claimed about its votes.";
    expect(await call("get_tab", { decision: street.fees, member: "gilmore" })).toEqual({ content: [{ type: "text", text: why }], isError: true });
    const tab = await street.tabOf(street.fees, "gilmore");
    expect(await call("get_tab", { tab: tab._id })).toEqual({ content: [{ type: "text", text: why }], isError: true });
  });

  it("says what to do when an id or a name fits nothing", async () => {
    const { call } = caller(street.t);
    const cases: [unknown, string][] = [
      [{ tab: "nope" }, 'There is no tab with the id "nope". get_member_votes gives tab ids, or give get_tab a decision id and a member instead.'],
      [{ decision: "nope", member: "gilmore" }, 'There is no decision with the id "nope". find_decisions and get_meeting give decision ids.'],
      // A tab's id is not a decision's.
      [{ decision: (await street.tabOf(street.raises, "gilmore"))._id, member: "gilmore" }, "There is no decision with the id"],
      [{ decision: street.raises, member: "Coghill" }, 'No one member of this council matches "Coghill". Its members are: Flor Alvidrez (alvidrez)'],
    ];
    for (const [args, why] of cases) {
      const result = await call("get_tab", args);
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(why);
    }
  });
});

// ---- Congress ----
// House roll call 383 and Senate vote 340 of 2026 with every member's vote, the status file of the bill
// the House voted on, and five people from the public list of sitting members: all from the real files.

const THROUGH = { house: { key: "house-2026-383", date: "2026-12-21" }, senate: { key: "senate-2026-340", date: "2026-12-20" } };
const THROUGH_WORDS = "Current through House roll call 383 of 2026-12-21 and Senate vote 340 of 2026-12-20.";
const WHERE_FROM = "Copied from the House Clerk's and the Senate's published files. No model is involved, and there is no audio for Congress.";
const HOUSE_SAID = "The House did not agree to the Senate's changes to the Haiti Economic Lift Program Extension Act. It needed two thirds: 182 to 150.";
const SENATE_SAID =
  "The Senate did not end debate on taking up S. 4784 (An original bill to authorize appropriations for fiscal year 2027 for military activities of the Department of Defense, for military…). It needed three fifths: 56 to 42.";
const HOUSE_ROLL_CALL = {
  key: "house-2026-383",
  chamber: "house",
  date: "2026-12-21",
  at: "2026-12-21T21:41:00.000Z",
  said: HOUSE_SAID,
  question: "On Motion to Suspend the Rules and Concur in the Senate Amendments",
  measure: "H.R. 6504",
  needs: "two thirds",
  result: "Failed",
  passed: false,
  yeas: 182,
  nays: 150,
  present: 0,
  notVoting: 100,
  addsUp: true,
  sourceUrl: HOUSE_383,
};
const COLORADO_IN_THE_HOUSE = { yea: ["Boebert (R)", "Crank (R)", "Evans (R)", "Hurd (R)"], nay: ["Crow (D)", "Neguse (D)", "Pettersen (D)"], present: [], notVoting: ["DeGette (D)"], other: [] };
const COLORADO_IN_THE_SENATE = { yea: [], nay: ["Bennet (D)", "Hickenlooper (D)"], present: [], notVoting: [], other: [] };

describe("congress_votes", () => {
  it("gives the newest roll calls of both chambers, each as a sentence with the printed count, and how a state's members voted", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("congress_votes", { state: "CO" });
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({
      currentThrough: THROUGH,
      state: "CO",
      about: null,
      everyWord: true,
      rollCalls: [
        { ...HOUSE_ROLL_CALL, delegation: COLORADO_IN_THE_HOUSE },
        {
          key: "senate-2026-340",
          chamber: "senate",
          date: "2026-12-20",
          // 3:17 in the morning in Washington.
          at: "2026-12-20T08:17:00.000Z",
          said: SENATE_SAID,
          question: "On Cloture on the Motion to Proceed",
          measure: "S. 4784",
          needs: "three fifths",
          result: "Cloture on the Motion to Proceed Rejected",
          passed: false,
          yeas: 56,
          nays: 42,
          present: 0,
          notVoting: 2,
          addsUp: true,
          sourceUrl: SENATE_340,
          delegation: COLORADO_IN_THE_SENATE,
        },
      ],
      // Two roll calls are stored and ten were asked for, so there is nothing further back.
      older: null,
    });
    // The chambers' own addresses, as the readers build them.
    expect([HOUSE_383, SENATE_340]).toEqual(["https://clerk.house.gov/evs/2026/roll383.xml", "https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00340.xml"]);
    const lines = content[0].text.split("\n");
    for (const line of [
      `The 2 newest roll calls of Congress, newest first. ${THROUGH_WORDS}`,
      WHERE_FROM,
      `1. 2026-12-21, House roll call 383. ${HOUSE_SAID}`,
      "   As printed: “On Motion to Suspend the Rules and Concur in the Senate Amendments”, Failed. Yeas 182, nays 150, present 0, not voting 100.",
      "   Colorado: yea Boebert (R), Crank (R), Evans (R), Hurd (R); nay Crow (D), Neguse (D), Pettersen (D); not voting DeGette (D).",
      `   Key house-2026-383. The House Clerk's file: ${HOUSE_383}`,
      `2. 2026-12-20, Senate vote 340. ${SENATE_SAID}`,
      "   Colorado: nay Bennet (D), Hickenlooper (D).",
      `   Key senate-2026-340. The Senate's file: ${SENATE_340}`,
    ]) {
      expect(lines).toContain(line);
    }
    expect(mismatches(structuredContent, schemaOf("congress_votes"))).toEqual([]);
  });

  it("takes a state by its two letters or its name, and never takes Alaska for Alabama", async () => {
    const { call } = caller(street.t);
    for (const state of ["co", "Colorado", " colorado "]) {
      expect((await call("congress_votes", { state, limit: 1 })).structuredContent).toMatchObject({ state: "CO", rollCalls: [{ delegation: COLORADO_IN_THE_HOUSE }] });
    }
    // Who the House's own file has for each state, to compare with.
    const inTheHouse = (state: string) => inTheFiles.house.cast.filter((line) => line.state === state).length;
    for (const [state, code] of [["Alaska", "AK"], ["Alabama", "AL"], ["New York", "NY"], ["Washington", "WA"], ["Washington DC", "DC"], ["District of Columbia", "DC"]]) {
      const { structuredContent } = await call("congress_votes", { state, limit: 1 });
      expect(structuredContent.state).toBe(code);
      const { yea, nay, present, notVoting, other } = structuredContent.rollCalls[0].delegation;
      expect(yea.length + nay.length + present.length + notVoting.length + other.length).toBe(inTheHouse(code));
    }
    expect([inTheHouse("AK"), inTheHouse("AL")]).toEqual([1, 7]);
    const nowhere = await call("congress_votes", { state: "Atlantis" });
    expect(nowhere).toEqual({ content: [{ type: "text", text: '"Atlantis" is not a state or territory here. Give its two letters, such as CO, or its name, such as Colorado.' }], isError: true });
  });

  it("gives the roll calls alone when no state is asked for", async () => {
    const { content, structuredContent } = await caller(street.t).call("congress_votes", {});
    expect(structuredContent.state).toBeNull();
    expect(structuredContent.rollCalls.map((one: any) => [one.key, one.delegation])).toEqual([["house-2026-383", null], ["senate-2026-340", null]]);
    expect(content[0].text).not.toContain("Colorado");
    expect(mismatches(structuredContent, schemaOf("congress_votes"))).toEqual([]);
  });

  it("goes further back from the moment an answer gives, or from a day in Washington", async () => {
    const { call } = caller(street.t);
    const first = await call("congress_votes", { limit: 1 });
    expect(first.structuredContent.rollCalls.map((one: any) => one.key)).toEqual(["house-2026-383"]);
    expect(first.structuredContent.older).toBe("2026-12-21T21:41:00.000Z");
    expect(first.content[0].text).toContain('For the ones before these, call congress_votes again with before "2026-12-21T21:41:00.000Z".');
    const second = await call("congress_votes", { limit: 1, before: first.structuredContent.older });
    expect(second.structuredContent.rollCalls.map((one: any) => one.key)).toEqual(["senate-2026-340"]);

    // A day is taken as its start in Washington. The House voted on the afternoon of the 21st and the Senate early on the 20th.
    expect((await call("congress_votes", { before: "2026-12-21" })).structuredContent.rollCalls.map((one: any) => one.key)).toEqual(["senate-2026-340"]);
    const none = await call("congress_votes", { before: "2026-12-20" });
    expect(none.structuredContent.rollCalls).toEqual([]);
    expect(none.content[0].text).toContain(`No roll call is stored before then. ${THROUGH_WORDS}`);
    expect((await call("congress_votes", { before: "last week" })).content[0].text).toBe('"before" has to be a day such as 2026-12-01, or the "older" value from an earlier answer.');
  });

  it("finds the votes on a bill by the words in its names, subjects and official summary", async () => {
    const { call } = caller(street.t);
    // Only the House's bill is stored with its status file, so only its roll call can be found.
    for (const about of ["Haiti", "tariffs apparel", "H.R. 6504"]) {
      const { content, structuredContent, isError } = await call("congress_votes", { state: "CO", about });
      expect(isError).toBe(false);
      expect(structuredContent).toMatchObject({ about, everyWord: true, rollCalls: [{ key: "house-2026-383", delegation: COLORADO_IN_THE_HOUSE }], older: null });
      expect(content[0].text).toContain(`1 roll call on bills that have the words “${about}”, newest first.`);
      expect(mismatches(structuredContent, schemaOf("congress_votes"))).toEqual([]);
    }
    // No bill has both words, and it says so before showing the one that has the first.
    const some = await call("congress_votes", { about: "Haiti zebra" });
    expect(some.structuredContent).toMatchObject({ everyWord: false, rollCalls: [{ key: "house-2026-383" }] });
    expect(some.content[0].text).toContain("No bill has all of the words “Haiti zebra”. On bills that have some of them: 1 roll call, newest first.");
    const none = await call("congress_votes", { about: "zebra" });
    expect(none.isError).toBe(false);
    expect(none.structuredContent.rollCalls).toEqual([]);
    expect(none.content[0].text).toContain("No bill with a roll call has the words “zebra”.");
    // Looking back from before the vote finds nothing.
    expect((await call("congress_votes", { about: "Haiti", before: "2026-12-01" })).structuredContent.rollCalls).toEqual([]);
  });
});

describe("congress_roll_call", () => {
  it("gives one roll call with what it needed, its bill and official summary, and one state's votes", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("congress_roll_call", { key: "house-2026-383", state: "Colorado" });
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({
      currentThrough: THROUGH,
      rollCall: {
        ...HOUSE_ROLL_CALL,
        congress: 119,
        session: 2,
        number: 383,
        kind: "passage",
        title: "Haiti Economic Lift Program Extension Act",
        about: null,
        amendment: null,
        tieBreaker: null,
      },
      bill: {
        key: "119-hr-6504",
        title: expect.stringMatching(/^An act to treat amounts received/),
        policyArea: "Foreign Trade and International Finance",
        subjects: ["Caribbean area", "Haiti", "Tariffs"],
        moreSubjects: 0,
        summary: expect.stringMatching(/^Haiti Economic Lift Program Extension Act\nThis bill extends through December 31, 2028/),
        summaryAsOf: "2025-12-30",
        latestAction: { date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), text: expect.any(String) },
        sourceUrl: BILL_6504,
      },
      state: "CO",
      delegation: COLORADO_IN_THE_HOUSE,
    });
    expect(BILL_6504).toBe("https://www.govinfo.gov/bulkdata/BILLSTATUS/119/hr/BILLSTATUS-119hr6504.xml");
    const lines = content[0].text.split("\n");
    for (const line of [
      `House roll call 383, 2026-12-21. ${HOUSE_SAID}`,
      "What it was on, as printed: H.R. 6504, Haiti Economic Lift Program Extension Act.",
      "It needed two thirds to carry.",
      "The members' votes in the file add up to the totals it prints.",
      "Colorado: yea Boebert (R), Crank (R), Evans (R), Hurd (R); nay Crow (D), Neguse (D), Pettersen (D); not voting DeGette (D).",
      `The House Clerk's file: ${HOUSE_383}`,
      "Policy area: Foreign Trade and International Finance.",
      "Subjects: Caribbean area; Haiti; Tariffs.",
      "The Congressional Research Service's summary, of the bill as it stood on 2025-12-30:",
      `The bill's file: ${BILL_6504}`,
      `${THROUGH_WORDS} ${WHERE_FROM}`,
    ]) {
      expect(lines).toContain(line);
    }
    expect(mismatches(structuredContent, schemaOf("congress_roll_call"))).toEqual([]);
  });

  it("never gives every member's vote: only the state that was asked for, or nobody", async () => {
    const { call } = caller(street.t);
    // 432 members voted in the House's file. Eight of them are Colorado's.
    expect(inTheFiles.house.cast).toHaveLength(432);
    const elsewhere = inTheFiles.house.cast.filter((line) => line.state !== "CO").map((line) => line.lastName);
    const withState = await call("congress_roll_call", { key: "house-2026-383", state: "CO" });
    const without = await call("congress_roll_call", { key: "house-2026-383" });
    expect(without.structuredContent).toMatchObject({ state: null, delegation: null });
    for (const answer of [withState, without]) {
      const whole = JSON.stringify(answer);
      expect(whole.length).toBeLessThan(8000);
      // Nobody from another state is named anywhere in it. (Short names are left out: "Lee" is in other words too.)
      expect(elsewhere.filter((name) => name.length > 5 && whole.includes(`${name} (`))).toEqual([]);
    }
  });

  it("gives the Senate's longer line, and says when the bill's file is not stored", async () => {
    const { content, structuredContent } = await caller(street.t).call("congress_roll_call", { key: " SENATE-2026-340 ", state: "co" });
    expect(structuredContent.rollCall).toMatchObject({
      key: "senate-2026-340",
      kind: "procedure",
      needs: "three fifths",
      title: "Upon Reconsideration, Motion to Invoke Cloture on the Motion to Proceed to S. 4784",
      about: expect.stringMatching(/^An original bill to authorize appropriations for fiscal year 2027/),
      sourceUrl: SENATE_340,
    });
    expect(structuredContent.bill).toBeNull();
    expect(structuredContent.delegation).toEqual(COLORADO_IN_THE_SENATE);
    const lines = content[0].text.split("\n");
    expect(lines).toContain("The status file of the bill it names is not stored here.");
    expect(lines).toContain("It needed three fifths to carry.");
    expect(lines).toContain(`The Senate's file: ${SENATE_340}`);
    expect(mismatches(structuredContent, schemaOf("congress_roll_call"))).toEqual([]);
  });

  it("says so when the file's votes do not add up to its totals, and when a roll call decided nothing", async () => {
    // Written onto the stored roll call as a reader would store a file that does not add up, and a call of the roll.
    const { t } = await seeded();
    await t.run(async (ctx) => {
      const house = await ctx.db.query("rollCalls").withIndex("by_key", (q) => q.eq("key", "house-2026-383")).unique();
      await ctx.db.patch(house!._id, { addsUp: false });
      const senate = await ctx.db.query("rollCalls").withIndex("by_key", (q) => q.eq("key", "senate-2026-340")).unique();
      await ctx.db.patch(senate!._id, { kind: "quorum", needs: null, passed: null, tieBreaker: { by: "Vice President", vote: "Yea" } });
    });
    const { call } = caller(t);
    const house = await call("congress_roll_call", { key: "house-2026-383" });
    expect(house.structuredContent.rollCall.addsUp).toBe(false);
    expect(house.content[0].text.split("\n")).toContain("The members' votes in this file do not add up to the totals it prints.");
    expect((await call("congress_votes", { limit: 1 })).content[0].text.split("\n")).toContain("   The members' votes in this file do not add up to the totals it prints.");
    const senate = await call("congress_roll_call", { key: "senate-2026-340" });
    expect(senate.structuredContent.rollCall).toMatchObject({ needs: null, passed: null, tieBreaker: { by: "Vice President", vote: "Yea" } });
    expect(senate.content[0].text.split("\n")).toEqual(expect.arrayContaining(["It decided nothing, so it needed nothing to carry.", "The Vice President voted yea to break the tie."]));
    expect(mismatches(senate.structuredContent, schemaOf("congress_roll_call"))).toEqual([]);
  });

  it("says what a key looks like when there is no such roll call", async () => {
    const { call } = caller(street.t);
    const none = await call("congress_roll_call", { key: "house-2026-999" });
    expect(none).toEqual({
      content: [{ type: "text", text: `No roll call has the key "house-2026-999". A key looks like house-2026-383 or senate-2026-340. ${THROUGH_WORDS} congress_votes gives keys.` }],
      isError: true,
    });
    expect((await call("congress_roll_call", { key: "house-2026-383", state: "Narnia" })).isError).toBe(true);
    expect((await call("congress_roll_call", {})).content[0].text).toContain('congress_roll_call needs "key".');
  });
});

describe("congress_member_votes", () => {
  it("gives one member's votes, newest first, with who they are and a tally of all that is stored", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("congress_member_votes", { member: "DeGette" });
    expect(isError).toBe(false);
    expect(structuredContent).toEqual({
      currentThrough: THROUGH,
      member: {
        id: "D000197",
        name: "Diana DeGette",
        party: "D",
        chamber: "house",
        state: "CO",
        district: 1,
        seated: true,
        phone: "202-225-4431",
        office: "2111 Rayburn House Office Building Washington DC 20515-0601",
        site: "https://degette.house.gov",
      },
      stored: 1,
      tally: { yea: 0, nay: 0, present: 0, notVoting: 1, other: 0 },
      votes: [{ vote: "not-voting", key: "house-2026-383", chamber: "house", date: "2026-12-21", said: HOUSE_SAID, result: "Failed", passed: false, sourceUrl: HOUSE_383 }],
      older: null,
    });
    expect(content[0].text.split("\n")).toEqual([
      "Diana DeGette (D), representative for Colorado, district 1. Id D000197.",
      "1 vote stored: 0 yea, 0 nay, 0 present, 1 not voting.",
      `${THROUGH_WORDS} ${WHERE_FROM}`,
      "",
      `1. 2026-12-21, House roll call 383: did not vote. ${HOUSE_SAID}`,
      `   Key house-2026-383. The House Clerk's file: ${HOUSE_383}`,
    ]);
    expect(mismatches(structuredContent, schemaOf("congress_member_votes"))).toEqual([]);
  });

  it("finds a member by id, by either chamber's id, by name with a title, or by name and state", async () => {
    const { call } = caller(street.t);
    // "Mike" is not on the list. His last name is, and only one member has it.
    for (const member of ["B001267", "b001267", "S330", "Bennet", "Michael Bennet", "Senator Michael F. Bennet", "bennet, michael", "Mike Bennet"]) {
      const { structuredContent, isError } = await call("congress_member_votes", { member });
      expect(isError).toBe(false);
      expect(structuredContent).toMatchObject({ member: { id: "B001267", name: "Michael F. Bennet", chamber: "senate", state: "CO", district: null }, stored: 1, tally: { nay: 1 }, votes: [{ vote: "nay", key: "senate-2026-340" }] });
    }
    // Somebody known only from a vote file is found by the name that file printed.
    const hickenlooper = await call("congress_member_votes", { member: "Hickenlooper", state: "Colorado" });
    expect(hickenlooper.structuredContent.member).toMatchObject({ id: "S408", name: "John Hickenlooper", seated: false, phone: null });
    expect(hickenlooper.content[0].text.split("\n")[0]).toBe("John Hickenlooper (D), senator for Colorado. Not on the list of sitting members now. Id S408.");
    expect(mismatches(hickenlooper.structuredContent, schemaOf("congress_member_votes"))).toEqual([]);
  });

  it("says who a name could be when it fits more than one member, and takes the state to tell them apart", async () => {
    const { call } = caller(street.t);
    const scotts = await call("congress_member_votes", { member: "Scott" });
    expect(scotts.isError).toBe(true);
    expect(scotts.structuredContent).toBeUndefined();
    expect(scotts.content[0].text).toMatch(/^"Scott" fits \d members: /);
    expect(scotts.content[0].text).toContain("Tim Scott (R-SC, Senate, id S365)");
    expect(scotts.content[0].text).toContain("Give the id, the whole name, or the state as well.");
    const tim = await call("congress_member_votes", { member: "Scott", state: "SC" });
    expect(tim.structuredContent).toMatchObject({ member: { id: "S365", name: "Tim Scott", state: "SC" }, votes: [{ vote: "yea" }] });
    expect((await call("congress_member_votes", { member: "Tim Scott" })).structuredContent.member.id).toBe("S365");

    const nobody = await call("congress_member_votes", { member: "Zzyzx", state: "CO" });
    expect(nobody).toEqual({ content: [{ type: "text", text: 'No member of Congress from CO is called "Zzyzx" here. Call congress_members with a state for who sits for it, with their ids.' }], isError: true });
  });

  it("counts the newest 1,500 votes of a member who has more, and says that is what it counted", async () => {
    // Years of votes, written as the hourly look would store them: 1,500 older yeas under the one real vote.
    const { t } = await seeded();
    await t.run(async (ctx) => {
      const house = await ctx.db.query("rollCalls").withIndex("by_key", (q) => q.eq("key", "house-2026-383")).unique();
      for (let earlier = 1; earlier <= 1500; earlier++) {
        await ctx.db.insert("ballots", { rollCallId: house!._id, who: "D000197", state: "CO", chamber: "house", at: house!.at - earlier * 60_000, vote: "yea" });
      }
    });
    const { content, structuredContent } = await caller(t).call("congress_member_votes", { member: "DeGette", limit: 1 });
    // The newest 1,500 are her one "not voting" and 1,499 of the yeas. The oldest yea is left out.
    expect(structuredContent).toMatchObject({ stored: 1500, tally: { yea: 1499, nay: 0, present: 0, notVoting: 1, other: 0 } });
    expect(content[0].text.split("\n")[1]).toBe("Their newest 1500 votes: 1499 yea, 0 nay, 0 present, 1 not voting.");
  });

  it("goes further back, and says when there is nothing before a day", async () => {
    const { call } = caller(street.t);
    const all = await call("congress_member_votes", { member: "DeGette", limit: 1 });
    expect(all.structuredContent.older).toBe("2026-12-21T21:41:00.000Z");
    const before = await call("congress_member_votes", { member: "DeGette", before: all.structuredContent.older });
    expect(before.structuredContent).toMatchObject({ stored: 1, votes: [], older: null });
    expect(before.content[0].text.split("\n")).toContain("No vote of theirs is stored before then.");
    expect((await call("congress_member_votes", { member: "DeGette", before: "soon" })).isError).toBe(true);
  });
});

describe("congress_members", () => {
  it("gives a state's senators and representatives with how to reach them, and who is no longer on the list apart", async () => {
    const { content, structuredContent, isError } = await caller(street.t).call("congress_members", { state: "Colorado" });
    expect(isError).toBe(false);
    expect(structuredContent).toMatchObject({ state: "CO", name: "Colorado", sourceUrl: "https://unitedstates.github.io/congress-legislators/legislators-current.json" });
    // The two on the list first, the senator before the representative. Then the eight known only from the vote files.
    expect(structuredContent.members.slice(0, 2)).toEqual([
      { id: "B001267", name: "Michael F. Bennet", party: "D", chamber: "senate", district: null, phone: "202-224-5852", office: "261 Russell Senate Office Building Washington DC 20510", site: "https://www.bennet.senate.gov", termEnds: "2029-01-03", seated: true },
      { id: "D000197", name: "Diana DeGette", party: "D", chamber: "house", district: 1, phone: "202-225-4431", office: "2111 Rayburn House Office Building Washington DC 20515-0601", site: "https://degette.house.gov", termEnds: "2027-01-03", seated: true },
    ]);
    expect(structuredContent.members.slice(2).map((person: any) => [person.name, person.chamber, person.seated, person.phone])).toEqual([
      ["John Hickenlooper", "senate", false, null],
      ["Boebert", "house", false, null],
      ["Crank", "house", false, null],
      ["Crow", "house", false, null],
      ["Evans (CO)", "house", false, null],
      ["Hurd (CO)", "house", false, null],
      ["Neguse", "house", false, null],
      ["Pettersen", "house", false, null],
    ]);
    const lines = content[0].text.split("\n");
    for (const line of [
      "Colorado in Congress: 1 senator and 1 representative on the list of sitting members.",
      "  Michael F. Bennet (D). Phone 202-224-5852. 261 Russell Senate Office Building Washington DC 20510. https://www.bennet.senate.gov. Term ends 2029-01-03. Id B001267.",
      "  District 1: Diana DeGette (D). Phone 202-225-4431. 2111 Rayburn House Office Building Washington DC 20515-0601. https://degette.house.gov. Term ends 2027-01-03. Id D000197.",
      "Not on the list of sitting members now, though votes of theirs are stored:",
      "  John Hickenlooper (D), Senate. Id S408.",
      "Who is sitting, with name, district, office and phone, is from the House Clerk's and the Senate's own lists of their members: https://clerk.house.gov/xml/lists/MemberData.xml and https://www.senate.gov/general/contact_information/senators_cfm.xml",
      "Websites and term dates are from the public list kept by volunteers: https://unitedstates.github.io/congress-legislators/legislators-current.json. All three are read once a day.",
    ]) {
      expect(lines).toContain(line);
    }
    expect(mismatches(structuredContent, schemaOf("congress_members"))).toEqual([]);
  });

  it("knows a territory's member at large, and refuses a place that is not a state", async () => {
    const { call } = caller(street.t);
    const { content, structuredContent } = await call("congress_members", { state: "Puerto Rico" });
    expect(structuredContent.members).toEqual([expect.objectContaining({ id: "H001103", name: "Pablo José Hernández", district: 0, seated: true })]);
    expect(content[0].text).toContain("Puerto Rico in Congress: 0 senators and 1 representative on the list of sitting members.");
    expect(content[0].text).toContain("  At large: Pablo José Hernández (D).");
    expect((await call("congress_members", { state: "Mordor" })).isError).toBe(true);
    expect((await call("congress_members", {})).content[0].text).toContain('congress_members needs "state".');
  });
});

describe("what the server says about Congress", () => {
  it("says in its instructions and its guide that Congress is copied from the chambers' files, with no model and no audio", async () => {
    const { ask, get } = caller(street.t);
    const { instructions } = (await ask("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } })).body.result;
    for (const said of [
      "copied from the House Clerk's and the Senate's own published files, last on 2026-12-28. Newer votes are not here.",
      "No model is involved in the Congress record, and it has no audio: the House votes by card",
      "Start with congress_votes",
      "Start with list_poles",
    ]) {
      expect(instructions).toContain(said);
    }
    const page = await (await get()).text();
    expect(page).toContain("read how city councils and Congress voted");
    expect(page).toContain("published files, last on 2026-12-28");
    expect(page).toContain("there is no audio: the House votes by card");
    for (const name of NAMES) expect(page).toContain(`  ${name}: `);
  });

  it("says in every Congress tool's description where the record comes from", async () => {
    const { ask } = caller(street.t);
    const tools = (await ask("tools/list", undefined, { "MCP-Protocol-Version": "2025-11-25" })).body.result.tools.filter((tool: any) => tool.name.startsWith("congress_"));
    expect(tools).toHaveLength(4);
    for (const tool of tools.filter((one: any) => one.name !== "congress_members")) {
      expect(tool.description).toMatch(/House Clerk's and the Senate's (own )?published files/);
      expect(tool.description).toMatch(/[Nn]o model/);
      expect(tool.description).toMatch(/no audio/);
    }
    // The members are from each chamber's own list of them and from the list volunteers keep, and the tool says so.
    const members = tools.find((tool: any) => tool.name === "congress_members").description;
    expect(members).toContain("the House Clerk's and the Senate's own lists of their members");
    expect(members).toContain("github.com/unitedstates/congress-legislators");
  });
});

describe("the tab's own page, which get_tab reads from the same function", () => {
  it("still answers a share link with the member, the vote and their words", async () => {
    const gilmore = await street.tabOf(street.raises, "gilmore");
    const page = await street.t.query(api.poles.tab, { id: gilmore._id });
    expect(page).toMatchObject({ tab: { id: gilmore._id, lastName: "Gilmore", vote: "no", remark: { text: GILMORE_SAID } }, flyer: { id: street.raises, fileNumber: "26-1762" }, city: { slug: "denver" }, meeting: { key: "denver-13100" } });
    const shared = await street.t.fetch(`/t/${gilmore._id}`, { method: "GET" });
    expect(shared.status).toBe(200);
    const html = await shared.text();
    expect(html).toContain("<title>Gilmore: NO on “Raises for the mayor&#39;s appointees” · Take One</title>");
    expect(html).toContain(`<meta http-equiv="refresh" content="0; url=/tab/${gilmore._id}">`);
  });

  it("still has no page for a tab whose flyer was taken down, or for an id that is not a tab", async () => {
    const down = await street.tabOf(street.fees, "gilmore");
    expect(await street.t.query(api.poles.tab, { id: down._id })).toBeNull();
    expect(await street.t.query(api.poles.tab, { id: "nope" })).toBeNull();
    expect((await street.t.fetch(`/t/${down._id}`, { method: "GET" })).status).toBe(302);
  });
});

describe("a flyer a reader has flagged", () => {
  it("says so wherever it is given", async () => {
    const { t, raises } = await seeded();
    const flagged = await t.mutation(api.tabs.flag, { flyerId: raises, visitor: "visitor-0001", about: "words", note: "She did not say that." });
    expect(flagged.ok).toBe(true);
    const { call } = caller(t);
    const meeting = await call("get_meeting", { key: "denver-13100" });
    expect(meeting.structuredContent.decisions.map((one: any) => one.flagged)).toEqual([true, false]);
    expect(meeting.content[0].text).toContain("  Flagged: a reader says something on this flyer is wrong. It stays up, marked, while someone looks.");
    expect((await call("find_decisions", { query: "raises" })).structuredContent.decisions[0].flagged).toBe(true);
    const tab = await call("get_tab", { decision: raises, member: "gilmore" });
    expect(tab.structuredContent.decision.flagged).toBe(true);
    expect(tab.content[0].text.split("\n")).toContain("Flagged: a reader says something on this flyer is wrong. It stays up, marked, while someone looks.");
  });
});

describe("the limit", () => {
  it("lets one address make sixty calls at once, then asks it to wait, and leaves other addresses alone", async () => {
    // The clock is held still, so the allowance does not refill while the test runs.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    const { t } = await seeded();
    const busy = caller(t, "198.51.100.7");
    for (let made = 0; made < 60; made++) expect((await busy.ask("ping")).status).toBe(200);
    // Notifications do no work and are not counted.
    expect((await busy.send({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);

    // A protocol call is refused with 429.
    const refused = await busy.ask("tools/list");
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("1");
    expect(refused.body).toEqual({
      jsonrpc: "2.0",
      id: 61,
      error: { code: 429, message: "Too many calls in a minute from this address. Wait 1 second.", data: { retryAfterSeconds: 1 } },
    });
    expect((await busy.askNewest("server/discover")).status).toBe(429);
    // A tool call is answered, so the model reads that it should wait.
    const waiting = await busy.call("list_poles");
    expect(waiting).toEqual({ content: [{ type: "text", text: "Too many calls in a minute from this address. Wait 1 second, then call list_poles again." }], isError: true });
    const newest = await busy.askNewest("tools/call", { name: "list_poles", arguments: {} });
    expect(newest.status).toBe(200);
    expect(newest.body.result).toMatchObject({ resultType: "complete", isError: true });

    // Somebody else is not held up, whether their address is IPv4 or IPv6.
    expect((await caller(t, "198.51.100.8").call("list_poles")).isError).toBe(false);
    expect((await caller(t, "2001:db8:1:2::7").call("list_poles")).isError).toBe(false);

    // The allowance comes back at two a second: after the second it was told to wait, a call goes through.
    vi.setSystemTime(new Date("2026-12-27T12:00:01Z"));
    expect((await busy.call("list_poles")).isError).toBe(false);
    // And after a minute it has sixty at once again.
    vi.setSystemTime(new Date("2026-12-27T12:01:01Z"));
    for (let made = 0; made < 60; made++) expect((await busy.ask("ping")).status).toBe(200);
    expect((await busy.ask("ping")).status).toBe(429);
  });

  it("counts callers whose address is not known together, and reads the address from Cloudflare's header when that is all there is", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    const { t } = await seeded();
    const ping = (headers: Record<string, string> = {}) =>
      t.fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
    for (let made = 0; made < 60; made++) expect((await ping()).status).toBe(200);
    expect((await ping()).status).toBe(429);
    expect((await ping({ "cf-connecting-ip": "198.51.100.9" })).status).toBe(200);
  });

  it("counts every message of a batch, and a whole block of IPv6 addresses as one caller", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    const { t } = await seeded();
    const pings = Array.from({ length: 20 }, (_, at) => ({ jsonrpc: "2.0", id: at, method: "ping" }));
    // Three addresses in one /64, twenty calls each.
    for (const ip of ["2001:db8:aa:bb::1", "2001:db8:aa:bb:1:2:3:4", "2001:0db8:00aa:00bb:ffff::9"]) expect((await caller(t, ip).send(pings)).status).toBe(200);
    const over = await caller(t, "2001:db8:aa:bb::2").send(pings);
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe(429);
    // The next block along has its own allowance.
    expect((await caller(t, "2001:db8:aa:bc::1").send(pings)).status).toBe(200);
  });
});

describe("the small rules", () => {
  it("counts an IPv6 caller by the first half of their address, and an IPv4 caller by all of it", () => {
    expect(block("203.0.113.7")).toBe("203.0.113.7");
    expect(block("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(block("2001:db8:aa:bb::1")).toBe("2001:db8:aa:bb");
    expect(block("2001:0DB8:00aa:00bb:1:2:3:4")).toBe("2001:db8:aa:bb");
    expect(block("2001:db8::1")).toBe("2001:db8:0:0");
    expect(block("::1")).toBe("0:0:0:0");
  });

  it("checks a call's arguments against the tool's own schema", () => {
    const tool = TOOLS.find((one) => one.name === "find_decisions")!;
    expect(wrongWith({ query: "police overtime" }, tool)).toBeNull();
    expect(wrongWith({ query: "police overtime", limit: 10 }, tool)).toBeNull();
    // A null is taken as the argument left out, which is how some clients send one.
    expect(wrongWith({ query: "police overtime", limit: null }, tool)).toBeNull();
    expect(wrongWith({ limit: 3 }, tool)).toBe('find_decisions needs "query". The words to look for, between 2 and 80 characters.');
    expect(wrongWith({ query: "  a  " }, tool)).toBe('"query" is too short. The words to look for, between 2 and 80 characters.');
    expect(wrongWith({ query: "police", limit: "3" }, tool)).toContain('"limit" has to be a whole number.');
    expect(wrongWith({ query: "police", limit: 0 }, tool)).toBe('"limit" has to be between 1 and 10.');
  });

  it("describes every tool's answer in full: no tool returns a key its schema does not list", async () => {
    const { call } = caller(street.t);
    const gilmore = await street.tabOf(street.raises, "gilmore");
    const calls: [string, unknown][] = [
      ["list_poles", {}],
      ["get_meeting", { key: "denver-13100" }],
      ["get_meeting", { key: "denver-13112" }],
      ["get_meeting", { key: "pittsburgh-12187" }],
      ["find_decisions", { query: "ordinance resolution", limit: 10 }],
      ["find_decisions", { query: "zebra" }],
      ["get_member_votes", { city: "denver", member: "torres" }],
      ["get_member_votes", { city: "pittsburgh", member: "coghill" }],
      ["get_tab", { tab: gilmore._id }],
      ["get_tab", { decision: street.raises, member: "torres" }],
      ["get_tab", { decision: street.bridge, member: "coghill" }],
    ];
    for (const [name, args] of calls) {
      const { structuredContent, content, isError } = await call(name, args);
      expect(isError).toBe(false);
      expect(content).toHaveLength(1);
      expect(content[0].text.length).toBeGreaterThan(20);
      expect(mismatches(structuredContent, schemaOf(name))).toEqual([]);
    }
  });
});
