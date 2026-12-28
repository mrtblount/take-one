// HTTP: a share page for each tab, the record for agents, and the site itself.
//
// A link to a tab opens the single-page app, which a link preview cannot read. So /t/<id> answers
// with a small page of its own that names the member, the vote and their words for the preview, and
// sends a person on to the tab.
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { httpRouter } from "convex/server";
import { api, components, internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";
import { motionBehind, onTheVoteTo } from "./checks";
import * as mcp from "./mcp";

const http = httpRouter();

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const VOTE_WORD: Record<string, string> = {
  aye: "AYE",
  no: "NO",
  absent: "ABSENT",
  abstain: "ABSTAINED",
  excused: "EXCUSED",
  recused: "RECUSED",
};

http.route({
  pathPrefix: "/t/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const id = url.pathname.slice("/t/".length).replace(/\/$/, "");
    const page = await ctx.runQuery(api.poles.tab, { id });
    if (!page) return new Response(null, { status: 302, headers: { Location: "/" } });
    const { tab, flyer, city, meeting } = page;
    const vote = tab.vote ? VOTE_WORD[tab.vote] : "NOT VERIFIED";
    // On a vote to continue or to reject an item, an aye is an aye for that motion, and the title says so.
    const behind = motionBehind(flyer.outcome.word);
    const title = `${tab.lastName}: ${vote} ${behind === null ? "on" : onTheVoteTo(behind)} “${flyer.headline}”`;
    const words = tab.remark ? `“${tab.remark.text}”` : `Hear it from the recording of the ${city.name} ${city.body} meeting of ${meeting.date}.`;
    const target = `/tab/${tab.id}`;
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(title)} · Take One</title>
<meta name="description" content="${escape(words)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Take One">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(words)}">
<meta property="og:url" content="${escape(url.origin + url.pathname)}">
<meta property="og:image" content="${escape(url.origin)}/share.png">
${tab.clipUrl ? `<meta property="og:audio" content="${escape(tab.clipUrl)}">\n<meta property="og:audio:type" content="audio/mpeg">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(title)}">
<meta name="twitter:description" content="${escape(words)}">
<meta http-equiv="refresh" content="0; url=${escape(target)}">
<link rel="canonical" href="${escape(url.origin + target)}">
</head>
<body>
<p><a href="${escape(target)}">${escape(title)}</a></p>
<p>${escape(words)}</p>
</body>
</html>`;
    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }),
});

// AssemblyAI calls here when a whole-recording job has finished. It does not sign its callbacks, so
// it is asked to send back a value derived from the key, which only it and this deployment know.
http.route({
  path: "/assemblyai/done",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const key = env.ASSEMBLYAI_API_KEY;
    if (!key) return new Response(null, { status: 404 });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`take-one:${key}`));
    const expected = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (request.headers.get("x-take-one") !== expected) return new Response(null, { status: 401 });
    const meetingKey = new URL(request.url).searchParams.get("meeting");
    const { transcript_id: transcriptId, status } = (await request.json()) as { transcript_id?: string; status?: string };
    if (!meetingKey || !transcriptId) return new Response(null, { status: 400 });
    // Answer straight away and fetch the words in the background: the callback only says the job is done.
    if (status === "completed") await ctx.scheduler.runAfter(0, internal.assemblyai.collect, { meetingKey, transcriptId });
    return new Response(null, { status: 200 });
  }),
});

// The record for agents: an MCP server, open and read-only (mcp.ts). A call is a POST. A GET says what the address is.
http.route({ path: "/mcp", method: "POST", handler: mcp.post });
http.route({ path: "/mcp", method: "GET", handler: mcp.guide });
http.route({ path: "/mcp", method: "OPTIONS", handler: mcp.preflight });
http.route({ path: "/mcp", method: "DELETE", handler: mcp.noSession });
// The places a client looks for a sign-in. There is none here, and each of these says so.
for (const kind of ["oauth-protected-resource", "oauth-authorization-server", "openid-configuration"]) {
  for (const path of [`/.well-known/${kind}`, `/.well-known/${kind}/mcp`]) http.route({ path, method: "GET", handler: mcp.noSignIn });
}

// Everything else is the site, served from this deployment. Exact routes above win over this catch-all.
registerStaticRoutes(http, components.staticHosting);

export default http;
