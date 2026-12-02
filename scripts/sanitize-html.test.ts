import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeEntities,
  escapeHtml,
  isSafeUrl,
  renderSteamNewsHtml,
  sanitizeHtml
} from "../src/utils/sanitizeHtml.ts";

test("escapes the characters that can break out of text or attributes", () => {
  assert.equal(
    escapeHtml(`<img src=x onerror="alert('x')">&`),
    "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;"
  );
});

test("keeps the store-page tags Steam actually uses", () => {
  const html =
    "<h2>About</h2><p><strong>Bold</strong> and <em>italic</em> text.</p><ul><li>one</li></ul>";
  assert.equal(sanitizeHtml(html), html);
});

test("drops script and style elements together with their content", () => {
  assert.equal(
    sanitizeHtml("<p>safe</p><script>alert(1)</script><style>p{color:red}</style><p>after</p>"),
    "<p>safe</p><p>after</p>"
  );
  assert.equal(sanitizeHtml("<SCRIPT SRC=//evil.test/x.js></SCRIPT>remaining"), "remaining");
  assert.equal(sanitizeHtml("<iframe src='https://evil.test'>fallback</iframe>ok"), "ok");
});

test("strips every inline event handler", () => {
  const output = sanitizeHtml('<img src="https://cdn.test/a.png" onerror="alert(1)" onload="x()">');
  assert.equal(output, '<img src="https://cdn.test/a.png" />');
  assert.ok(!output.includes("onerror"));
});

test("strips javascript and other active URL schemes after entity decoding", () => {
  for (const href of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "&#106;avascript:alert(1)",
    "java&Tab;script:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:msgbox(1)",
    "file:///C:/Windows/System32/calc.exe"
  ]) {
    const output = sanitizeHtml(`<a href="${href}">x</a>`);
    assert.equal(output, "<a>x</a>", `should have dropped href=${href}`);
  }
});

test("keeps http, https, mailto, image data URLs and relative links", () => {
  assert.equal(
    sanitizeHtml('<a href="https://store.steampowered.com/app/1">s</a>'),
    '<a href="https://store.steampowered.com/app/1">s</a>'
  );
  assert.equal(sanitizeHtml('<a href="mailto:a@b.test">m</a>'), '<a href="mailto:a@b.test">m</a>');
  assert.equal(sanitizeHtml('<a href="#section">jump</a>'), '<a href="#section">jump</a>');
  assert.equal(
    sanitizeHtml('<img src="data:image/png;base64,iVBORw0KGgo=">'),
    '<img src="data:image/png;base64,iVBORw0KGgo=" />'
  );
  assert.equal(isSafeUrl("//cdn.test/a.png"), true);
});

test("adds rel=noopener to target=_blank links", () => {
  assert.equal(
    sanitizeHtml('<a href="https://x.test" target="_blank">x</a>'),
    '<a href="https://x.test" target="_blank" rel="noopener noreferrer">x</a>'
  );
  assert.equal(
    sanitizeHtml('<a href="https://x.test" target="evil">x</a>'),
    '<a href="https://x.test">x</a>'
  );
});

test("unwraps unknown tags but keeps their text", () => {
  assert.equal(sanitizeHtml("<marquee><custom-tag>hi</custom-tag></marquee>"), "hi");
  assert.equal(sanitizeHtml("<svg><text>boom</text></svg>tail"), "tail");
});

test("drops comments, doctypes and malformed markup", () => {
  assert.equal(sanitizeHtml("<!-- secret --><p>a</p>"), "<p>a</p>");
  assert.equal(sanitizeHtml("<!DOCTYPE html><p>a</p>"), "<p>a</p>");
  assert.equal(sanitizeHtml("<p>a < b</p>"), "<p>a &lt; b</p>");
});

test("escapes attribute values so they cannot break out of quotes", () => {
  const output = sanitizeHtml(
    '<img src="https://cdn.test/a.png" alt=\'"><script>alert(1)</script>\'>'
  );
  assert.ok(!output.includes("<script"));
  assert.ok(output.startsWith('<img src="https://cdn.test/a.png"'));
});

test("decodes numeric and named entities", () => {
  assert.equal(decodeEntities("&#106;&#x61;&amp;&quot;&colon;"), 'ja&":');
});

test("rebuilds Steam news BBCode as sanitized HTML", () => {
  const html = renderSteamNewsHtml("[h2]Patch 1.1[/h2]\n[b]Fixed[/b] a crash.");
  assert.equal(
    html,
    '<h2 class="text-lg font-bold text-slate-100 mt-3 mb-1.5">Patch 1.1</h2><br /><strong class="font-bold text-white">Fixed</strong> a crash.'
  );
});

test("never lets BBCode smuggle markup or active URLs", () => {
  const injectedMarkup = renderSteamNewsHtml('<img src=x onerror="alert(1)">');
  assert.ok(!injectedMarkup.includes("<img src=x"));
  assert.ok(injectedMarkup.includes("&lt;img src=x"));

  const badLink = renderSteamNewsHtml("[url=javascript:alert(1)]click[/url]");
  assert.ok(!badLink.includes("javascript:"));
  assert.equal(badLink, "click");

  const badImg = renderSteamNewsHtml("[img]javascript:alert(1)[/img]");
  assert.ok(!badImg.includes("<img"));
});

test("rewrites Steam clan image placeholders", () => {
  assert.equal(
    renderSteamNewsHtml("[img]{STEAM_CLAN_IMAGE}/abc123.png[/img]"),
    '<div class="my-3 overflow-hidden rounded-xl border border-white/10 shadow-lg"><img src="https://clan.akamai.steamstatic.com/images/abc123.png" alt="" class="w-full max-h-[420px] object-cover" loading="lazy" /></div>'
  );
});

test("returns an empty string for empty input", () => {
  assert.equal(renderSteamNewsHtml(""), "");
  assert.equal(sanitizeHtml(""), "");
});
