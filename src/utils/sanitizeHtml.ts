/**
 * Dependency-free HTML sanitizer for third-party content (Steam store page HTML,
 * Steam news BBCode). Both end up inside `dangerouslySetInnerHTML`, and the Tauri
 * webview exposes `window.__TAURI_INTERNALS__` to any script that runs there, so a
 * single injected `onerror=` handler escalates to filesystem / launcher commands.
 *
 * Strategy (no DOMParser, so it is testable under plain Node):
 *  - whitelist tags; unknown tags are unwrapped (their text survives, the tag does not)
 *  - script/style/iframe-like tags are dropped together with their content
 *  - attribute whitelist per tag, all `on*` and `style` attributes are dropped
 *  - URL attributes (`href`, `src`, `poster`) must be http(s)/mailto/data:image or relative
 *  - every emitted attribute value is re-escaped, so a value can never break out of quotes
 */

const DROP_CONTENT_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "applet",
  "noscript",
  "template",
  "svg",
  "math",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "link",
  "meta",
  "base",
  "frame",
  "frameset"
]);

const ALLOWED_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "code",
  "dd",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
  "video",
  "source"
]);

const VOID_TAGS = new Set(["br", "hr", "img", "source"]);

const GLOBAL_ATTRS = new Set(["class", "title", "id", "dir", "lang", "role"]);

const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height", "loading", "decoding"]),
  video: new Set(["src", "poster", "controls", "preload", "loop", "muted", "width", "height"]),
  source: new Set(["src", "type"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  ol: new Set(["start", "type"])
};

const URL_ATTRS = new Set(["href", "src", "poster"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  colon: ":",
  tab: "\t",
  newline: "\n"
};

/** Decode the entity forms a browser would decode inside an attribute value. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, body: string) => {
    if (body.startsWith("#")) {
      const isHex = body[1] === "x" || body[1] === "X";
      const code = parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * True when a URL is safe to place in href/src. Relative URLs (including `#anchor`
 * and `/path`) are allowed; only http(s), mailto and inline raster images are allowed
 * for absolute URLs, which blocks javascript:, vbscript:, data:text/html and file:.
 */
export function isSafeUrl(rawValue: string): boolean {
  const collapsed = decodeEntities(rawValue)
    // Browsers ignore embedded whitespace/control chars when resolving a scheme.
    .replace(/[\u0000-\u0020\u007f]/g, "")
    .trim();
  if (!collapsed) return false;

  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(collapsed);
  if (!schemeMatch) return true;
  const scheme = schemeMatch[1].toLowerCase();
  if (scheme === "http" || scheme === "https" || scheme === "mailto") return true;
  if (scheme === "data") {
    return /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(collapsed);
  }
  return false;
}

interface ParsedAttr {
  name: string;
  value: string | null;
}

function findTagEnd(html: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function parseAttrs(source: string): ParsedAttr[] {
  const attrs: ParsedAttr[] = [];
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(source)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? null;
    attrs.push({ name, value });
  }
  return attrs;
}

function renderAttrs(tag: string, attrs: ParsedAttr[]): string {
  let out = "";
  let addedTargetBlank = false;
  for (const { name, value } of attrs) {
    if (name.startsWith("on") || name === "style" || name === "srcdoc") continue;
    const allowed = GLOBAL_ATTRS.has(name) || TAG_ATTRS[tag]?.has(name);
    if (!allowed) continue;
    const cleanValue = value === null ? "" : decodeEntities(value);

    if (URL_ATTRS.has(name) && !isSafeUrl(cleanValue)) continue;
    if (name === "target") {
      if (cleanValue !== "_blank" && cleanValue !== "_self") continue;
      addedTargetBlank = cleanValue === "_blank";
    }
    out += ` ${name}="${escapeHtml(cleanValue)}"`;
  }
  // External links opened by rendered store/news content must not get window.opener.
  if (tag === "a" && addedTargetBlank && !attrs.some((a) => a.name === "rel")) {
    out += ` rel="noopener noreferrer"`;
  }
  return out;
}

/** Remove every tag/attribute not on the whitelist, keeping safe text content. */
export function sanitizeHtml(html: string): string {
  if (!html) return "";

  let output = "";
  let index = 0;

  while (index < html.length) {
    const lt = html.indexOf("<", index);
    if (lt === -1) {
      output += html.slice(index);
      break;
    }
    output += html.slice(index, lt);

    // A `<` that is not followed by a tag-ish character is plain text in HTML; keep it
    // as escaped text instead of letting it swallow the following markup.
    if (!/[a-zA-Z/!?]/.test(html[lt + 1] ?? "")) {
      output += "&lt;";
      index = lt + 1;
      continue;
    }

    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      index = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt);
      index = end === -1 ? html.length : end + 1;
      continue;
    }

    const gt = findTagEnd(html, lt + 1);
    if (gt === -1) {
      output += escapeHtml(html.slice(lt));
      break;
    }

    const raw = html.slice(lt + 1, gt);
    const closing = raw.startsWith("/");
    const body = closing ? raw.slice(1) : raw;
    const nameMatch = /^\s*([a-zA-Z][a-zA-Z0-9:-]*)/.exec(body);
    index = gt + 1;

    if (!nameMatch) {
      output += escapeHtml(html.slice(lt, gt + 1));
      continue;
    }

    const tag = nameMatch[1].toLowerCase();

    if (DROP_CONTENT_TAGS.has(tag)) {
      if (!closing) {
        const closeRe = new RegExp(`</${tag}\\s*>`, "i");
        const rest = html.slice(index);
        const closeMatch = closeRe.exec(rest);
        index = closeMatch ? index + closeMatch.index + closeMatch[0].length : html.length;
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) continue;

    if (closing) {
      if (!VOID_TAGS.has(tag)) output += `</${tag}>`;
      continue;
    }

    const attrs = renderAttrs(tag, parseAttrs(body.slice(nameMatch[0].length)));
    const selfClosing = raw.trimEnd().endsWith("/");
    if (VOID_TAGS.has(tag) || selfClosing) {
      output += `<${tag}${attrs} />`;
    } else {
      output += `<${tag}${attrs}>`;
    }
  }

  return output;
}

/**
 * Convert Steam news BBCode into sanitized HTML. The input is escaped before any tag
 * is produced, so BBCode bodies can never smuggle markup; only URLs are validated and
 * re-emitted inside attributes.
 */
export function renderSteamNewsHtml(bbcode: string): string {
  if (!bbcode) return "";

  let formatted = escapeHtml(bbcode);

  formatted = formatted.replace(
    /\{STEAM_CLAN_IMAGE\}\/([^\s\]'"]+)/gi,
    (_match, path: string) => `https://clan.akamai.steamstatic.com/images/${path}`
  );

  formatted = formatted.replace(/\[img\]([^\[]+)\[\/img\]/gi, (match, url: string) => {
    if (!isSafeUrl(url.trim())) return match;
    return `<div class="my-3 overflow-hidden rounded-xl border border-white/10 shadow-lg"><img src="${url.trim()}" alt="" class="w-full max-h-[420px] object-cover" loading="lazy" /></div>`;
  });

  formatted = formatted.replace(
    /\[h1\](.*?)\[\/h1\]/gi,
    '<h1 class="text-xl font-bold text-white mt-4 mb-2">$1</h1>'
  );
  formatted = formatted.replace(
    /\[h2\](.*?)\[\/h2\]/gi,
    '<h2 class="text-lg font-bold text-slate-100 mt-3 mb-1.5">$1</h2>'
  );
  formatted = formatted.replace(
    /\[h3\](.*?)\[\/h3\]/gi,
    '<h3 class="text-sm font-bold text-slate-200 mt-2 mb-1">$1</h3>'
  );

  formatted = formatted.replace(
    /\[b\](.*?)\[\/b\]/gi,
    '<strong class="font-bold text-white">$1</strong>'
  );
  formatted = formatted.replace(/\[i\](.*?)\[\/i\]/gi, '<em class="italic text-slate-300">$1</em>');

  formatted = formatted.replace(
    /\[url=([^\]]+)\](.*?)\[\/url\]/gi,
    (_match, href: string, label: string) => {
      const url = href.trim();
      if (!isSafeUrl(url)) return label;
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="theme-accent-text underline font-medium hover:opacity-80">${label}</a>`;
    }
  );
  formatted = formatted.replace(/\[url\](.*?)\[\/url\]/gi, (_match, href: string) => {
    const url = href.trim();
    if (!isSafeUrl(url)) return _match;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="theme-accent-text underline font-medium hover:opacity-80">${url}</a>`;
  });

  formatted = formatted.replace(
    /\[list\]/gi,
    '<ul class="list-disc list-inside space-y-1 my-2 text-slate-200">'
  );
  formatted = formatted.replace(/\[\/list\]/gi, "</ul>");
  formatted = formatted.replace(
    /\[\*\](.*?)(?=(\[\*\]|\[\/list\]|$))/gi,
    '<li class="text-xs leading-relaxed">$1</li>'
  );

  formatted = formatted.replace(/\[\/?(spoiler|quote|code|table|tr|th|td)[^\]]*\]/gi, "");

  // Only our own generated tags exist at this point; the sanitizer is a safety net for
  // malformed BBCode (e.g. an unclosed [url] tag swallowing later markup).
  formatted = sanitizeHtml(formatted);

  formatted = formatted.replace(/\n\n+/g, "<br /><br />").replace(/\n/g, "<br />");

  return formatted;
}
