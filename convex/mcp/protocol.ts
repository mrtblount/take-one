// The MCP protocol: JSON-RPC 2.0 over HTTP, in every version agents speak today. Pure: no database
// and no network. mcp.ts hands it a request, the tools and a way to run one, and gets the answer back.
//
// Two kinds of client reach the one address. Since 2026-07-28 there is no handshake: every request
// names its version in `_meta`, the same facts are repeated in headers, and server/discover says what
// the server speaks. Older clients (2025-03-26 to 2025-11-25) open with `initialize`. Nothing is
// remembered between requests either way, so there are no session ids.

export const NEWEST = "2026-07-28";
/** The versions that open with `initialize`, newest first. */
export const WITH_HANDSHAKE = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const VERSIONS = [NEWEST, ...WITH_HANDSHAKE];
/** The last version whose clients send no version header, and the only one that lets messages share a POST. */
const OLDEST = "2025-03-26";

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;
// The specification asks that a server's own codes stay outside JSON-RPC's reserved range. This one is the HTTP status.
const TOO_MANY = 429;

const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";
const CAPABILITIES_KEY = "io.modelcontextprotocol/clientCapabilities";
const SERVER_KEY = "io.modelcontextprotocol/serverInfo";

/** The list of tools does not change between deploys, so a client may keep it this long. */
const FRESH_FOR_MS = 5 * 60_000;
const MOST_IN_A_BATCH = 20;
const CAPABILITIES = { tools: { listChanged: false } };

export type Json = Record<string, unknown>;
type Id = string | number;

/** A tool as a client is told about it. */
export type Listing = { name: string; title: string; description: string; inputSchema: Json; outputSchema: Json };
/** What a tool came back with: words for a model, the same facts as data, or what went wrong. */
export type Called = { text: string; data?: Json; failed?: boolean };

export type Server = {
  info: { name: string; title: string; version: string; websiteUrl: string };
  instructions: string;
  tools: Listing[];
  /** Runs a tool that is on the list, with arguments that already fit its schema. */
  call: (name: string, args: Json) => Promise<Called>;
  /** Counts this many calls against the caller's allowance. Null when they may go ahead, else the seconds to wait. */
  admit: (calls: number) => Promise<number | null>;
};

export type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is Id => typeof value === "string" || typeof value === "number";
const reply = (id: Id, result: Json) => ({ jsonrpc: "2.0", id, result });
const failure = (id: Id | null, code: number, message: string, data?: unknown) => ({
  jsonrpc: "2.0",
  ...(id === null ? {} : { id }),
  error: { code, message, ...(data === undefined ? {} : { data }) },
});
const refuse = (status: number, id: Id | null, code: number, message: string, data?: unknown): Answer => ({ status, body: failure(id, code, message, data) });
const unsupported = (id: Id | null, requested: string) =>
  refuse(400, id, UNSUPPORTED_VERSION, "Unsupported protocol version", { supported: VERSIONS, requested });

/** Answers one POST to the endpoint. */
export async function answer(headers: Headers, text: string, server: Server): Promise<Answer> {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse(400, null, PARSE_ERROR, "Parse error: the body is not JSON.");
  }
  const header = headers.get("MCP-Protocol-Version");
  const params = isObject(body) && isObject(body.params) ? body.params : {};
  const said = isObject(params._meta) ? params._meta[VERSION_KEY] : undefined;
  // A request that names its own version, in its body or its header, is one of the new kind.
  if (said !== undefined || header === NEWEST) return await withoutHandshake(headers, body, server);
  return await withHandshake(header, body, server);
}

/** 2026-07-28: one request per POST, and everything the server needs to know is in it. */
async function withoutHandshake(headers: Headers, body: unknown, server: Server): Promise<Answer> {
  if (!isObject(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return refuse(400, null, INVALID_REQUEST, "Invalid request: not a JSON-RPC 2.0 request.");
  }
  const { id, method } = body;
  // This version has no notifications for a client to send over HTTP. One that arrives is taken and ignored.
  if (id === undefined) return { status: 202 };
  if (!isId(id)) return refuse(400, null, INVALID_REQUEST, "Invalid request: an id is a string or a number.");
  const params = isObject(body.params) ? body.params : {};
  const meta = isObject(params._meta) ? params._meta : {};
  const version = meta[VERSION_KEY];
  if (typeof version !== "string" || !isObject(meta[CAPABILITIES_KEY])) {
    return refuse(400, id, INVALID_PARAMS, `Every request carries _meta["${VERSION_KEY}"] and _meta["${CAPABILITIES_KEY}"].`);
  }
  if (version !== NEWEST) return unsupported(id, version);
  // The headers repeat the body so that a proxy can route on them without reading it. They have to agree.
  const differs = headersDiffer(headers, version, method, params);
  if (differs) return refuse(400, id, HEADER_MISMATCH, `Header mismatch: ${differs}`);

  const routed = await route("stateless", method, params, version, server, await server.admit(1));
  if ("error" in routed) {
    const { code, message, data } = routed.error;
    // An unknown method is a 404 here, so that a client can tell this server from an older one.
    return { ...refuse(routed.status ?? (code === METHOD_NOT_FOUND ? 404 : 200), id, code, message, data), headers: routed.headers };
  }
  const cached = method === "tools/call" ? {} : { ttlMs: FRESH_FOR_MS, cacheScope: "public" };
  return { status: 200, body: reply(id, { resultType: "complete", ...routed.result, ...cached, _meta: { [SERVER_KEY]: server.info } }) };
}

/** What the headers say that the body does not, in words. Null when they agree. */
function headersDiffer(headers: Headers, version: string, method: string, params: Json): string | null {
  const pairs: [string, string | null, unknown][] = [
    ["MCP-Protocol-Version", headers.get("MCP-Protocol-Version"), version],
    ["Mcp-Method", headers.get("Mcp-Method"), method],
  ];
  if (method === "tools/call") pairs.push(["Mcp-Name", decoded(headers.get("Mcp-Name")), params.name]);
  for (const [name, inHeader, inBody] of pairs) {
    if (inHeader !== inBody) return `${name} is ${inHeader ?? "missing"} and the body says ${String(inBody)}.`;
  }
  return null;
}

/** A header value that could not be sent as plain ASCII arrives as =?base64?…?=. */
function decoded(value: string | null): string | null {
  const wrapped = value === null ? null : /^=\?base64\?(.*)\?=$/.exec(value);
  if (!wrapped) return value;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(wrapped[1]), (letter) => letter.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** 2025-03-26 to 2025-11-25: the client opens with `initialize`. Nothing is kept from it: each request stands alone. */
async function withHandshake(header: string | null, body: unknown, server: Server): Promise<Answer> {
  const version = header ?? OLDEST;
  if (!WITH_HANDSHAKE.includes(version)) return unsupported(null, version);
  const batch = Array.isArray(body);
  if (batch && version !== OLDEST) return refuse(400, null, INVALID_REQUEST, "Invalid request: one JSON-RPC message per POST.");
  const messages: unknown[] = batch ? body : [body];
  if (messages.length === 0 || messages.length > MOST_IN_A_BATCH) {
    return refuse(400, null, INVALID_REQUEST, `Invalid request: between 1 and ${MOST_IN_A_BATCH} messages per POST.`);
  }
  const malformed = failure(null, INVALID_REQUEST, "Invalid request: not a JSON-RPC 2.0 message.");
  const read = messages.map((message) => {
    if (!isObject(message) || message.jsonrpc !== "2.0") return { reply: malformed };
    const { id, method } = message;
    // A notification, or an answer to a question this server never asks: taken, and not answered.
    if (typeof method !== "string") return "result" in message || "error" in message ? null : { reply: malformed };
    if (id === undefined) return null;
    if (!isId(id)) return { reply: malformed };
    return { id, method, params: isObject(message.params) ? message.params : {} };
  });
  if (!batch && read[0] && "reply" in read[0]) return { status: 400, body: read[0].reply };

  const asked = read.filter((one) => one !== null && "method" in one).length;
  const wait = asked > 0 ? await server.admit(asked) : null;
  if (batch && wait !== null) return busy(null, wait);
  const replies: unknown[] = [];
  for (const one of read) {
    if (one === null) continue;
    if ("reply" in one) {
      replies.push(one.reply);
      continue;
    }
    const routed = await route("handshake", one.method, one.params, version, server, wait);
    if ("error" in routed) {
      const said = failure(one.id, routed.error.code, routed.error.message, routed.error.data);
      if (!batch) return { status: routed.status ?? 200, body: said, headers: routed.headers };
      replies.push(said);
    } else replies.push(reply(one.id, routed.result));
  }
  if (replies.length === 0) return { status: 202 };
  return { status: 200, body: batch ? replies : replies[0] };
}

/** Over the allowance: what a protocol call is told, and the header that says when to come back. */
const waitFor = (seconds: number) => `Too many calls in a minute from this address. Wait ${seconds} second${seconds === 1 ? "" : "s"}`;
const tooMany = (seconds: number) => ({
  error: { code: TOO_MANY, message: `${waitFor(seconds)}.`, data: { retryAfterSeconds: seconds } },
  status: 429,
  headers: { "Retry-After": String(seconds) },
});
const busy = (id: Id | null, seconds: number): Answer => {
  const { error, status, headers } = tooMany(seconds);
  return { ...refuse(status, id, error.code, error.message, error.data), headers };
};

type Routed =
  | { result: Json }
  | { error: { code: number; message: string; data?: unknown }; status?: number; headers?: Record<string, string> };

/** One request, answered. `wait` is set when the caller is over their allowance. */
async function route(era: "stateless" | "handshake", method: string, params: Json, version: string, server: Server, wait: number | null): Promise<Routed> {
  const known = era === "stateless" ? ["server/discover", "tools/list", "tools/call"] : ["initialize", "ping", "tools/list", "tools/call"];
  if (!known.includes(method)) return { error: { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` } };
  if (wait !== null && method !== "tools/call") return tooMany(wait);
  switch (method) {
    case "initialize": {
      // The answer names the version the client should go on in: its own when that is one that opens
      // this way, else the newest that does. 2026-07-28 has no `initialize` to answer.
      const theirs = params.protocolVersion;
      const protocolVersion = typeof theirs === "string" && WITH_HANDSHAKE.includes(theirs) ? theirs : WITH_HANDSHAKE[0];
      return { result: { protocolVersion, capabilities: CAPABILITIES, serverInfo: server.info, instructions: server.instructions } };
    }
    case "server/discover":
      return { result: { supportedVersions: VERSIONS, capabilities: CAPABILITIES, instructions: server.instructions } };
    case "ping":
      return { result: {} };
    case "tools/list":
      // There is one page, so no cursor is ever handed out.
      if (params.cursor !== undefined) return { error: { code: INVALID_PARAMS, message: "Invalid cursor: the list of tools is one page." } };
      return { result: { tools: server.tools.map((tool) => listed(tool, version)) } };
    // tools/call: the only method left.
    default: {
      const tool = server.tools.find((one) => one.name === params.name);
      const names = server.tools.map((one) => one.name).join(", ");
      if (!tool) return { error: { code: INVALID_PARAMS, message: `Unknown tool: ${String(params.name)}. The tools are: ${names}.` } };
      const args = params.arguments ?? {};
      if (!isObject(args)) return { error: { code: INVALID_PARAMS, message: "Invalid params: a tool's arguments are a JSON object." } };
      // A model reads a tool's answer and not a protocol error, so what it can put right comes back as an answer.
      if (wait !== null) return { result: shown({ text: `${waitFor(wait)}, then call ${tool.name} again.`, failed: true }) };
      const wrong = wrongWith(args, tool);
      if (wrong) return { result: shown({ text: wrong, failed: true }) };
      try {
        return { result: shown(await server.call(tool.name, args)) };
      } catch (error) {
        console.error(`mcp: ${tool.name} failed`, error);
        return { error: { code: INTERNAL_ERROR, message: `Internal error: ${tool.name} could not be answered. Try again.` } };
      }
    }
  }
}

/** A tool as this version of the protocol lists it. Titles and output schemas arrived in 2025-06-18. */
function listed(tool: Listing, version: string) {
  const { name, title, description, inputSchema, outputSchema } = tool;
  // Every tool only reads, and only from this app's own record.
  const annotations = { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  return version === OLDEST ? { name, description, inputSchema, annotations } : { name, title, description, inputSchema, outputSchema, annotations };
}

/** A tool's answer as the protocol carries it. Data is left out of a failure: it has no shape to promise. */
const shown = ({ text, data, failed = false }: Called): Json => ({
  content: [{ type: "text", text }],
  ...(data && !failed ? { structuredContent: data } : {}),
  isError: failed,
});

/**
 * Checks a call's arguments against the tool's own schema, for the few kinds of rule the tools here use:
 * required, text or whole number, shortest and longest, smallest and largest. Returns what is wrong
 * in words a model can act on, or null.
 */
export function wrongWith(args: Json, tool: Pick<Listing, "name" | "inputSchema">): string | null {
  const properties = (tool.inputSchema.properties ?? {}) as Record<string, { type: string; description?: string; minLength?: number; maxLength?: number; minimum?: number; maximum?: number }>;
  const required = (tool.inputSchema.required ?? []) as string[];
  const takes = Object.keys(properties).length > 0 ? `Its arguments are: ${Object.keys(properties).join(", ")}.` : "It takes no arguments.";
  for (const name of Object.keys(args)) {
    if (!(name in properties)) return `${tool.name} has no argument called "${name}". ${takes}`;
  }
  for (const [name, rule] of Object.entries(properties)) {
    const value = args[name];
    if (value === undefined || value === null) {
      if (required.includes(name)) return `${tool.name} needs "${name}". ${rule.description ?? ""}`.trim();
      continue;
    }
    if (rule.type === "string") {
      if (typeof value !== "string") return `"${name}" has to be text. ${rule.description ?? ""}`.trim();
      const length = value.trim().length;
      if (length < (rule.minLength ?? 0)) return `"${name}" is too short. ${rule.description ?? ""}`.trim();
      if (length > (rule.maxLength ?? Infinity)) return `"${name}" is too long: at most ${rule.maxLength} characters.`;
    } else if (typeof value !== "number" || !Number.isInteger(value)) {
      return `"${name}" has to be a whole number. ${rule.description ?? ""}`.trim();
    } else if (value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity)) {
      return `"${name}" has to be between ${rule.minimum} and ${rule.maximum}.`;
    }
  }
  return null;
}
