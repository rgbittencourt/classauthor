import { safeResourceUrl } from "./resource-identity.js";

const SAFE_HTML_TAGS = new Set("a p br hr strong b em i u s del ins sub sup ul ol li blockquote pre code h1 h2 h3 h4 h5 h6 div span table caption colgroup col thead tbody tfoot tr th td img".split(" "));
const VOID_HTML_TAGS = new Set(["br", "hr", "img", "col"]);
const DROP_CONTENT_TAGS = new Set(["script", "style", "iframe", "object", "embed", "svg", "math", "template", "noscript"]);
const DATA_IMAGE_URL = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|svg\+xml);base64,[a-z0-9+/]+={0,2}$/i;
const DATA_AUDIO_URL = /^data:audio\/(?:mpeg|mp3|wav|x-wav|ogg|opus|webm|mp4|aac|flac|m4a);base64,[a-z0-9+/]+={0,2}$/i;

export function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}

function escapeHtmlText(value) {
  return String(value ?? "").replace(/&(?!(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decodeHtmlAttribute(value) {
  return String(value ?? "")
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => { const code = Number.parseInt(hex, 16); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""; })
    .replace(/&#([0-9]+);?/g, (_, decimal) => { const code = Number.parseInt(decimal, 10); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""; })
    .replace(/&colon;?/gi, ":").replace(/&tab;?/gi, "\t").replace(/&newline;?/gi, "\n")
    .replace(/&quot;/gi, "\"").replace(/&apos;?/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function markupAttribute(markup, name) {
  const attributes = String(markup ?? "").matchAll(/\b([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi);
  for (const match of attributes) {
    if (match[1].toLowerCase() === name.toLowerCase()) return decodeHtmlAttribute(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return "";
}

function safeSvgDataUri(value) {
  if (!/^data:image\/svg\+xml;base64,/i.test(value) || value.length > 82000) return "";
  try {
    const binary = globalThis.atob(value.slice(value.indexOf(",") + 1));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const svg = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (svg.length > 60000 || !/<svg\b[\s\S]*<\/svg>/i.test(svg)) return "";
    if (/<\s*(script|foreignObject|iframe|object|embed|image|audio|video|use)\b/i.test(svg) || /\son[a-z]+\s*=/i.test(svg)) return "";
    if (/<\s*!doctype|<\s*!entity|\bxml:base\s*=/i.test(svg) || /@import/i.test(svg)) return "";
    for (const match of svg.matchAll(/\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      const target = match[1] ?? match[2] ?? match[3] ?? "";
      if (!/^#[a-z0-9_.:-]+$/i.test(target)) return "";
    }
    for (const match of svg.matchAll(/url\s*\(([^)]*)\)/gi)) {
      const target = match[1].trim().replace(/^["']|["']$/g, "");
      if (!/^#[a-z0-9_.:-]+$/i.test(target)) return "";
    }
    return value;
  } catch {
    return "";
  }
}

export function safeImageSource(value) {
  const raw = String(value ?? "").trim();
  if (!DATA_IMAGE_URL.test(raw)) return safeResourceUrl(raw);
  return /^data:image\/svg\+xml;base64,/i.test(raw) ? safeSvgDataUri(raw) : raw;
}

function safeAudioSource(value) {
  const raw = String(value ?? "").trim();
  return DATA_AUDIO_URL.test(raw) ? raw : safeResourceUrl(raw);
}

function safeSpotifySource(value) {
  const raw = String(value ?? "").trim();
  if (/^spotify:(?:track|album|playlist|episode|show|artist):[a-z0-9]{22}$/i.test(raw)) return raw;
  const safe = safeResourceUrl(raw);
  if (!safe) return "";
  const url = new URL(safe);
  if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return "";
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0]?.startsWith("intl-")) parts.shift();
  if (parts[0] === "embed") parts.shift();
  return parts.length === 2 && /^(?:track|album|playlist|episode|show|artist)$/i.test(parts[0]) && /^[a-z0-9]{22}$/i.test(parts[1]) ? safe : "";
}

export function safeExternalEmbed(value) {
  const raw = String(value ?? "").trim();
  let src = safeResourceUrl(raw);
  let title = "";
  if (!src) {
    const iframe = raw.match(/<iframe\b[^>]*>/i)?.[0];
    if (!iframe) return "";
    src = safeResourceUrl(markupAttribute(iframe, "src"));
    title = String(markupAttribute(iframe, "title")).trim().slice(0, 160);
  }
  if (!src) return "";
  return `<iframe src="${escapeHtml(src)}"${title ? ` title="${escapeHtml(title)}"` : ""} loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-forms allow-presentation" allowfullscreen></iframe>`;
}

export function sanitizeStudentHtml(value) {
  const tokens = String(value ?? "").match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][^>]*>|[^<]+|</gi) || [];
  const stack = [];
  let output = "";
  let droppedTag = "";
  let droppedDepth = 0;
  const closeTag = (name) => {
    const index = stack.map((entry) => entry.name).lastIndexOf(name);
    if (index < 0) return;
    while (stack.length > index) {
      const entry = stack.pop();
      if (entry.emitted) output += `</${entry.name}>`;
    }
  };

  tokens.forEach((token) => {
    if (token.startsWith("<!--") || token.startsWith("<!")) return;
    const match = token.match(/^<\s*(\/?)\s*([a-z][a-z0-9:-]*)\b([\s\S]*?)>$/i);
    if (!match) { if (!droppedTag) output += escapeHtmlText(token); return; }
    const closing = Boolean(match[1]);
    const name = match[2].toLowerCase();
    const selfClosing = /\/\s*>$/.test(token);
    if (droppedTag) {
      if (name === droppedTag) {
        if (closing) droppedDepth -= 1;
        else if (!selfClosing) droppedDepth += 1;
        if (droppedDepth <= 0) { droppedTag = ""; droppedDepth = 0; }
      }
      return;
    }
    if (!closing && DROP_CONTENT_TAGS.has(name)) {
      if (!selfClosing) { droppedTag = name; droppedDepth = 1; }
      return;
    }
    if (!SAFE_HTML_TAGS.has(name)) return;
    if (closing) { closeTag(name); return; }
    if (name === "a") {
      const href = safeResourceUrl(markupAttribute(token, "href"));
      const nestedAnchor = stack.some((entry) => entry.name === "a" && entry.emitted);
      const emitted = Boolean(href && !nestedAnchor);
      if (emitted) output += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">`;
      stack.push({ name, emitted });
      return;
    }
    if (name === "img") {
      const src = safeImageSource(markupAttribute(token, "src"));
      if (src) output += `<img src="${escapeHtml(src)}" alt="${escapeHtml(markupAttribute(token, "alt"))}">`;
      return;
    }
    if (name === "col") { output += "<col>"; return; }
    let attributes = "";
    if (name === "ol") {
      const start = Number(markupAttribute(token, "start"));
      if (Number.isInteger(start) && start > 0 && start <= 10000) attributes += ` start="${start}"`;
    }
    if (name === "td" || name === "th") {
      for (const attribute of ["colspan", "rowspan"]) {
        const span = Number(markupAttribute(token, attribute));
        if (Number.isInteger(span) && span > 0 && span <= 100) attributes += ` ${attribute}="${span}"`;
      }
      const scope = markupAttribute(token, "scope").toLowerCase();
      if (name === "th" && ["row", "col", "rowgroup", "colgroup"].includes(scope)) attributes += ` scope="${scope}"`;
    }
    output += `<${name}${attributes}>`;
    if (!VOID_HTML_TAGS.has(name)) stack.push({ name, emitted: true });
  });
  while (stack.length) {
    const entry = stack.pop();
    if (entry.emitted) output += `</${entry.name}>`;
  }
  return output;
}

export function sanitizeStudentMarkup(value) {
  const safeMarkdown = String(value ?? "").replace(/(!?)\[([^\]]*)\]\(([^)\r\n]*)\)/g, (whole, image, label, destination) => {
    const target = destination.trim().match(/^(<[^>]*>|[^\s]+)(?:\s+["'][\s\S]*["'])?$/);
    if (!target) return label;
    const rawUrl = decodeHtmlAttribute(target[1].replace(/^<|>$/g, ""));
    const safeUrl = image ? safeImageSource(rawUrl) : safeResourceUrl(rawUrl);
    return safeUrl ? `${image}[${label}](${safeUrl})` : label;
  });
  return sanitizeStudentHtml(safeMarkdown);
}

export function sanitizeStudentProperties(value, blockType, sanitizeMarkup = sanitizeStudentHtml, { allStrings = false } = {}) {
  const visit = (entry, property = "") => {
    if (Array.isArray(entry)) return entry.map((item) => visit(item, property)).filter((item) => item !== undefined);
    if (entry && typeof entry === "object") {
      const result = {};
      Object.entries(entry).forEach(([key, item]) => {
        const safe = visit(item, key);
        if (safe !== undefined) result[key] = safe;
      });
      return result;
    }
    if (typeof entry !== "string") return entry;
    if (blockType === "externalembed" && ["href", "url", "link"].includes(property)) return safeExternalEmbed(entry) || undefined;
    if (["href", "url", "link"].includes(property) || /(?:url|uri)$/i.test(property)) {
      const safe = safeResourceUrl(entry);
      return safe || (entry.trim() ? undefined : "");
    }
    if (property === "embed") return safeExternalEmbed(entry) || undefined;
    if (property === "spotify") return safeSpotifySource(entry) || undefined;
    if (property === "src") {
      const safe = blockType === "audio" ? safeAudioSource(entry)
        : blockType === "externalembed" ? safeExternalEmbed(entry)
          : blockType === "lessonPlan" ? safeImageSource(entry) || safeAudioSource(entry)
            : safeImageSource(entry);
      return safe || undefined;
    }
    if (property === "body" || property === "html" || allStrings) return sanitizeMarkup(entry);
    return entry;
  };
  return visit(value);
}
