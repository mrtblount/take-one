// Try the MCP endpoint from outside, the way an agent's client reaches it.
//
// Usage: npx tsx scripts/try-mcp.ts <address> [state]      e.g. https://<deployment>.convex.site/mcp CO
//
// It connects with the official MCP client, lists the tools, and calls each one once with arguments
// taken from the answer before: the council tools first, then the Congress tools for one state
// (Colorado unless another is given). The official client checks every answer against the tool's own output
// schema. Then it asks the same address in the newest protocol version by hand, because the official
// client (1.x) opens with a handshake and 2026-07-28 has none. It prints a line or two per step and
// exits with an error if anything is not as it should be.
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const NEWEST = "2026-07-28";
const TOOLS = ["list_poles", "get_meeting", "find_decisions", "get_member_votes", "get_tab", "congress_votes", "congress_roll_call", "congress_member_votes", "congress_members"];

type Options = {
  /** How requests are sent. The tests pass one that reaches the test backend with no network in between. */
  fetch?: typeof fetch;
  say?: (line: string) => void;
  /** The state whose members the Congress tools are asked about. */
  state?: string;
};
// The answers are read below as whatever the server sent (`any`), and checked by hand.

/** Runs every step against one address. Returns what was wrong, in words: nothing when all is well. */
export async function tryMcp(address: string, { fetch: send = fetch, say = console.log, state = "CO" }: Options = {}): Promise<string[]> {
  const wrong: string[] = [];
  const expect = (ok: boolean, what: string) => {
    if (!ok) {
      wrong.push(what);
      say(`  WRONG: ${what}`);
    }
  };

  // 1. The official client: the handshake, the list of tools, and each tool once.
  const transport = new StreamableHTTPClientTransport(new URL(address), { fetch: send });
  const client = new Client({ name: "take-one-try", version: "1.0.0" });
  // The client asks for a stream of events after it connects. The server has none, and says so with a 405.
  client.onerror = (error) => expect(false, `the client reported: ${error.message}`);
  await client.connect(transport);
  const server = client.getServerVersion();
  say(`Connected to ${server?.name} ${server?.version} in protocol version ${transport.protocolVersion}.`);
  expect(Object.keys(client.getServerCapabilities() ?? {}).join() === "tools", "the server offers something other than tools");
  expect((client.getInstructions() ?? "").includes("list_poles"), "the server's instructions do not name its first tool");

  const { tools } = await client.listTools();
  say(`${tools.length} tools: ${tools.map((tool) => tool.name).join(", ")}.`);
  expect(TOOLS.every((name) => tools.some((tool) => tool.name === name)), `one of ${TOOLS.join(", ")} is not listed`);
  for (const tool of tools) {
    expect(tool.annotations?.readOnlyHint === true, `${tool.name} is not marked read-only`);
    expect(tool.outputSchema !== undefined, `${tool.name} has no output schema`);
  }

  const call = async (name: string, args: Record<string, unknown>): Promise<any> => {
    try {
      // The client checks the data against the tool's output schema and throws when it does not fit.
      const result: any = await client.callTool({ name, arguments: args });
      const text: string = result.content?.[0]?.text ?? "";
      expect(result.isError !== true, `${name} came back as an error: ${text}`);
      expect(text !== "", `${name} gave no text`);
      expect(result.structuredContent !== undefined, `${name} gave no structured content`);
      say(`${name}(${JSON.stringify(args)}): ${text.split("\n")[0]} [${text.length} characters of text, ${JSON.stringify(result.structuredContent ?? null).length} of data]`);
      return result.structuredContent ?? {};
    } catch (error) {
      expect(false, `${name} failed: ${error instanceof Error ? error.message : String(error)}`);
      return {};
    }
  };

  const street = await call("list_poles", {});
  const pole = (street.poles ?? []).find((one: any) => one.meetings.some((meeting: any) => meeting.status === "posted" && meeting.decisions > 0));
  const key: string | undefined = pole?.meetings.find((meeting: any) => meeting.status === "posted" && meeting.decisions > 0)?.key;
  if (!key) {
    expect(false, "no finished meeting with a decision is on a pole, so the other tools could not be tried");
  } else {
    const meeting = await call("get_meeting", { key });
    // A decision where somebody's own words are on a tab, when there is one: that tab has the most to show.
    const decision = (meeting.decisions ?? []).find((one: any) => one.quoted.length > 0) ?? meeting.decisions?.[0];
    const member: string | undefined = decision?.quoted[0] ?? decision?.votes.aye[0] ?? decision?.votes.no[0];
    if (!decision || !member) {
      expect(false, `${key} has no decision with a vote on it`);
    } else {
      const word = [...String(decision.headline).matchAll(/[\p{L}]{4,}/gu)].map((match) => match[0]).sort((a, b) => b.length - a.length)[0] ?? decision.headline;
      const found = await call("find_decisions", { query: word });
      expect((found.decisions ?? []).length > 0, `find_decisions found nothing for "${word}", a word in a headline`);
      const votes = await call("get_member_votes", { city: pole.city, member });
      expect((votes.votes ?? []).length > 0, `get_member_votes has no vote for ${member}`);
      const tab = await call("get_tab", { decision: decision.id, member });
      expect(typeof tab.shareUrl === "string" && tab.shareUrl.includes("/t/"), "get_tab gave no share page");
      expect(tab.decision?.id === decision.id, "get_tab answered about another decision");
      const again = await call("get_tab", { tab: tab.tab });
      expect(again.tab === tab.tab, "get_tab by tab id answered about another tab");
      if (tab.quote) say(`  ${tab.member.name} said: “${tab.quote}”`);
      if (tab.audio) say(`  Audio: ${tab.audio.url}`);
      say(`  Share page: ${tab.shareUrl}`);
    }
  }
  // Congress, for one state: the newest votes, one of them in full, who sits for the state, and one member's votes.
  const newest = await call("congress_votes", { state, limit: 3 });
  const rollCall = newest.rollCalls?.[0];
  if (!rollCall) {
    expect(false, "no roll call of Congress is stored, so the other Congress tools could not be tried");
  } else {
    expect(newest.rollCalls.every((one: any) => /^https:\/\/(clerk\.house\.gov|www\.senate\.gov)\//.test(one.sourceUrl)), "a roll call does not carry its chamber's own file address");
    expect(newest.rollCalls.every((one: any) => one.delegation !== null), `congress_votes did not say how ${state} voted`);
    say(`  ${rollCall.date}: ${rollCall.said}`);
    say(`  ${state}: ${JSON.stringify(rollCall.delegation)}`);
    const one = await call("congress_roll_call", { key: rollCall.key, state });
    expect(one.rollCall?.key === rollCall.key && one.rollCall?.sourceUrl === rollCall.sourceUrl, "congress_roll_call answered about another roll call");
    expect(JSON.stringify(one).length < 12_000, "congress_roll_call gave more than one state's votes");
    if (one.bill) say(`  The bill: ${one.bill.title} (${one.bill.sourceUrl})`);
    // The votes on the same bill, found by its number: the search the hard way round.
    const measured = newest.rollCalls.find((each: any) => each.measure && /^(H|S)\./.test(each.measure));
    if (measured) {
      const about = await call("congress_votes", { about: measured.measure, limit: 5 });
      expect((about.rollCalls ?? []).some((each: any) => each.key === measured.key), `congress_votes about "${measured.measure}" did not find ${measured.key}`);
    }
    const seats = await call("congress_members", { state });
    const sitting = (seats.members ?? []).filter((person: any) => person.seated);
    say(`  ${sitting.map((person: any) => `${person.name} (${person.party})`).join(", ")}`);
    const person = sitting[0] ?? seats.members?.[0];
    if (!person) {
      expect(false, `congress_members has nobody for ${state}`);
    } else {
      const record = await call("congress_member_votes", { member: person.id, limit: 3 });
      expect(record.member?.id === person.id, "congress_member_votes answered about another member");
      expect((record.votes ?? []).length > 0, `congress_member_votes has no vote for ${person.name}`);
      say(`  ${person.name}: ${JSON.stringify(record.tally)} over ${record.stored} votes. Newest: ${record.votes?.[0]?.vote} on ${record.votes?.[0]?.key}.`);
      const byName = await call("congress_member_votes", { member: person.name, state, limit: 1 });
      expect(byName.member?.id === person.id, `congress_member_votes did not find ${person.name} by name`);
    }
  }

  // What a model gets wrong comes back as a tool's answer it can read, not as a protocol error.
  const refused: any = await client.callTool({ name: "get_meeting", arguments: {} }).catch((error: unknown) => ({ threw: String(error) }));
  expect(refused.isError === true, `a call without its argument should come back as a tool error, and came back as ${JSON.stringify(refused).slice(0, 200)}`);
  say(`get_meeting({}): refused as a tool error: ${refused.content?.[0]?.text ?? ""}`);
  await client.close();

  // 2. The newest protocol version, by hand: no handshake, the version in every request.
  const ask = async (method: string, params: Record<string, unknown> = {}) => {
    const meta = { "io.modelcontextprotocol/protocolVersion": NEWEST, "io.modelcontextprotocol/clientInfo": { name: "take-one-try", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} };
    const response = await send(address, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": NEWEST,
        "Mcp-Method": method,
        ...(typeof params.name === "string" ? { "Mcp-Name": params.name } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }),
    });
    const body: any = await response.json().catch(() => null);
    expect(response.status === 200 && body?.result?.resultType === "complete", `${method} in ${NEWEST} answered ${response.status} ${JSON.stringify(body).slice(0, 200)}`);
    return body?.result ?? {};
  };
  const discovered = await ask("server/discover");
  say(`server/discover: speaks ${(discovered.supportedVersions ?? []).join(", ")}.`);
  expect((discovered.supportedVersions ?? []).includes(NEWEST), `server/discover does not list ${NEWEST}`);
  const listed = await ask("tools/list");
  expect((listed.tools ?? []).length === tools.length, `tools/list in ${NEWEST} lists ${listed.tools?.length} tools, and the handshake version ${tools.length}`);
  const called = await ask("tools/call", { name: "list_poles", arguments: {} });
  expect(called.isError === false && called.structuredContent !== undefined, `list_poles in ${NEWEST} gave no data`);
  say(`tools/list and tools/call in ${NEWEST}: ${(listed.tools ?? []).length} tools, list_poles answered.`);

  // 3. Somebody opens the address to see what it is.
  const guide = await send(address, { method: "GET", headers: { Accept: "text/plain" } });
  const page = await guide.text();
  expect(guide.status === 200 && TOOLS.every((name) => page.includes(name)), `GET answered ${guide.status} without naming the tools`);
  say(`GET: ${page.split("\n")[0]} (${page.length} characters).`);
  return wrong;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [address, state] = process.argv.slice(2);
  if (!address) {
    console.error("usage: npx tsx scripts/try-mcp.ts <address> [state]      e.g. https://<deployment>.convex.site/mcp CO");
    process.exit(2);
  }
  tryMcp(address, { state }).then(
    (wrong) => {
      console.log(wrong.length === 0 ? "\nAll of it worked." : `\n${wrong.length} thing${wrong.length === 1 ? "" : "s"} wrong:\n${wrong.map((what) => `  ${what}`).join("\n")}`);
      process.exit(wrong.length === 0 ? 0 : 1);
    },
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
