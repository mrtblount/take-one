// The official MCP client, pointed at the endpoint. This runs the script a person runs against the
// live site (scripts/try-mcp.ts) against the test backend instead, with no network in between: the
// client's requests are handed straight to the HTTP router.
//
// It runs under Node, not the edge runtime the other backend tests use, because the client compiles
// each tool's output schema into a checking function, which the edge runtime does not allow.
import { expect, it } from "vitest";
import { tryMcp } from "../../scripts/try-mcp";
import { seeded, SITE } from "./seeded";

it("the official client shakes hands, lists the tools, and gets an answer it accepts from each one", async () => {
  process.env.CONVEX_SITE_URL = SITE;
  const { t } = await seeded();
  const said: string[] = [];
  const wrong = await tryMcp(`${SITE}/mcp`, {
    fetch: (input, init) => t.fetch(new URL(input instanceof Request ? input.url : String(input)).pathname, init),
    say: (line) => said.push(line),
  });
  expect(wrong).toEqual([]);
  // The client settles on the newest version it speaks, and every tool answered it.
  expect(said[0]).toBe("Connected to take-one 1.0.0 in protocol version 2025-11-25.");
  expect(said[1]).toBe("9 tools: list_poles, get_meeting, find_decisions, get_member_votes, get_tab, congress_votes, congress_roll_call, congress_member_votes, congress_members.");
  for (const tool of [
    "list_poles({})",
    'get_meeting({"key":"denver-13100"})',
    "find_decisions(",
    "get_member_votes(",
    'get_tab({"decision"',
    'get_tab({"tab"',
    'congress_votes({"state":"CO","limit":3})',
    'congress_roll_call({"key":"house-2026-383","state":"CO"})',
    'congress_votes({"about":"H.R. 6504","limit":5})',
    'congress_members({"state":"CO"})',
    'congress_member_votes({"member":"B001267","limit":3})',
    'congress_member_votes({"member":"Michael F. Bennet","state":"CO","limit":1})',
  ]) {
    expect(said.some((line) => line.startsWith(tool))).toBe(true);
  }
  expect(said).toContain("  2026-12-21: The House did not agree to the Senate's changes to the Haiti Economic Lift Program Extension Act. It needed two thirds: 182 to 150.");
  expect(said).toContain("  Stacie Gilmore said: “it is my vote and I'm in this role to say no to this gross increase of salary.”");
  expect(said).toContain("server/discover: speaks 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26.");
});
