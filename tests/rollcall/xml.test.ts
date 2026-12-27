import { describe, expect, it } from "vitest";
import { attr, field, find, kid, kids, plain, root, text } from "../../convex/rollcall/xml";

const DOC = `<?xml version="1.0" encoding="utf-8"?>
<!-- a comment with a <tag> in it -->
<bill id="a" note='x > y'>
  <title>The bill&apos;s own &amp; only title</title>
  <related>
    <item><title>Somebody else's title</title></item>
    <item><title>Another</title><item><title>Nested twice</title></item></item>
  </related>
  <empty/>
  <summary><text><![CDATA[<p>Kept <b>as written</b> &nbsp;</p>]]></text></summary>
  <question>On the Amendment <measure>S.Amdt. 4272</measure></question>
</bill>`;

describe("reading XML one level at a time", () => {
  const top = root(DOC)!;

  it("finds the element that wraps the file, past the declaration and a comment", () => {
    expect(top.name).toBe("bill");
    expect(root("not xml at all")).toBeNull();
    expect(root("")).toBeNull();
  });

  it("lists only the elements directly inside, however deep the ones below them go", () => {
    expect([...kids(DOC, top)].map((el) => el.name)).toEqual(["title", "related", "empty", "summary", "question"]);
    const related = kid(DOC, top, "related")!;
    expect([...kids(DOC, related)].map((el) => el.name)).toEqual(["item", "item"]);
  });

  it("takes the bill's own title, not one that belongs to something listed inside it", () => {
    expect(field(DOC, top, "title")).toBe("The bill's own & only title");
    expect(text(DOC, find(DOC, top, "related", "item", "title"))).toBe("Somebody else's title");
    expect(find(DOC, top, "related", "nothing", "title")).toBeNull();
    expect(field(DOC, top, "nothing")).toBe("");
  });

  it("keeps a quoted section exactly as written, and does not take a tag inside it for a real one", () => {
    expect(field(DOC, top, "summary")).toBe("<p>Kept <b>as written</b> &nbsp;</p>");
    expect([...kids(DOC, kid(DOC, top, "summary")!)].map((el) => el.name)).toEqual(["text"]);
  });

  it("reads the words of an element that has other elements among them", () => {
    expect(field(DOC, top, "question")).toBe("On the Amendment S.Amdt. 4272");
  });

  it("reads attributes, even one with a '>' in it", () => {
    expect(attr(top, "id")).toBe("a");
    expect(attr(top, "note")).toBe("x > y");
    expect(attr(top, "missing")).toBe("");
    expect(text(DOC, kid(DOC, top, "empty"))).toBe("");
  });

  it("turns escapes back into characters", () => {
    expect(plain("&lt;a&gt; &quot;b&quot; &#8220;c&#x201D; &unknown;")).toBe('<a> "b" “c” &unknown;');
  });
});
