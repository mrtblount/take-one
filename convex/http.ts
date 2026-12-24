// HTTP: a share page for each tab, and the site itself.
//
// A link to a tab opens the single-page app, which a link preview cannot read. So /t/<id> answers
// with a small page of its own that names the member, the vote and their words for the preview, and
// sends a person on to the tab.
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { httpRouter } from "convex/server";
import { api, components } from "./_generated/api";
import { httpAction } from "./_generated/server";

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
    const title = `${tab.lastName}: ${vote} on “${flyer.headline}”`;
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

// Everything else is the site, served from this deployment. Exact routes above win over this catch-all.
registerStaticRoutes(http, components.staticHosting);

export default http;
