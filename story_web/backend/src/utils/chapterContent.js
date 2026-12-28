const sanitizeHtml = require("sanitize-html");
const { decode, encode } = require("html-entities");
const { normalizeImportedText } = require("./textNormalization");

const ALLOWED_TAGS = [
  "p", "br", "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "em", "b", "i", "u", "blockquote", "ul", "ol", "li", "hr",
];
const WATERMARK_PATTERN = /^(?:www\.)?dtv-ebook(?:\.com\.vn|-tien\.com)?[.!]?$/i;
const BLOCK_PATTERN = /<(p|h[1-6]|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
const FIRST_BLOCK_PATTERN = /^\s*<(p|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/i;

const comparableText = (value) => normalizeImportedText(String(value || ""))
  .normalize("NFC")
  .replace(/\u00a0/g, " ")
  .replace(/\s+/g, " ")
  .replace(/[“”"'`]/g, "")
  .replace(/[.:,\-–—]+$/g, "")
  .trim()
  .toLocaleLowerCase("vi");

const plainText = (html) => normalizeImportedText(decode(sanitizeHtml(String(html || ""), {
  allowedTags: [],
  allowedAttributes: {},
})))
  .replace(/\u00a0/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const plainTextToParagraphs = (value) => String(value || "")
  .replace(/\r\n?/g, "\n")
  .replace(/\u00a0/g, " ")
  .split(/\n\s*\n+/)
  .map((paragraph) => paragraph.trim())
  .filter(Boolean)
  .map((paragraph) => `<p>${encode(paragraph).replace(/\n/g, "<br />")}</p>`)
  .join("");

const removeEmptyBlocks = (html) => {
  let current = String(html || "");
  let previous;
  do {
    previous = current;
    current = current
      .replace(/<(p|h[1-6]|blockquote|li)\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/\1>/gi, "")
      .replace(/(?:\s|&nbsp;)*<hr\s*\/?>(?:\s|&nbsp;)*/gi, "<hr />");
  } while (current !== previous);
  return current;
};

const removeKnownWatermarks = (html) => String(html || "").replace(BLOCK_PATTERN, (match, tag, body) => (
  WATERMARK_PATTERN.test(comparableText(plainText(body))) ? "" : match
));

const removeDuplicateTitle = (html, { chapterName, chapterNum } = {}) => {
  const match = String(html || "").match(FIRST_BLOCK_PATTERN);
  if (!match) return html;

  const firstText = comparableText(plainText(match[2]));
  const name = comparableText(chapterName);
  const candidates = new Set([name]);
  if (name && Number.isFinite(Number(chapterNum))) {
    candidates.add(comparableText(`Chương ${Number(chapterNum)}: ${chapterName}`));
    candidates.add(comparableText(`Chương ${Number(chapterNum)} ${chapterName}`));
  }
  return firstText && candidates.has(firstText) ? String(html).slice(match[0].length) : html;
};

const canonicalizeChapterHtml = (content, options = {}) => {
  const normalized = normalizeImportedText(String(content || "")).normalize("NFC");
  const source = /<\/?[a-z][\s\S]*>/i.test(normalized)
    ? normalized.replace(/<\/?div\b[^>]*>/gi, (tag) => (tag.startsWith("</") ? "</p>" : "<p>"))
    : plainTextToParagraphs(normalized);

  let cleaned = sanitizeHtml(source, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {},
    disallowedTagsMode: "discard",
    exclusiveFilter: (frame) => ["script", "style", "nav", "iframe"].includes(frame.tag),
  });
  cleaned = removeEmptyBlocks(cleaned);
  cleaned = removeKnownWatermarks(cleaned);
  cleaned = removeDuplicateTitle(cleaned, options);
  cleaned = removeEmptyBlocks(cleaned)
    .replace(/>\s+</g, "><")
    .trim();

  return normalizeImportedText(cleaned).normalize("NFC");
};

const meaningfulChapterText = (content, options = {}) => {
  const withoutEmptyBlocks = removeEmptyBlocks(content);
  const withoutWatermarks = removeKnownWatermarks(withoutEmptyBlocks);
  const withoutDuplicateTitle = removeDuplicateTitle(withoutWatermarks, options);
  return comparableText(plainText(withoutDuplicateTitle));
};

const isSafeCanonicalChange = (before, after, options = {}) => {
  if (!after || before === after) return false;
  const originalText = meaningfulChapterText(before, options);
  const canonicalText = meaningfulChapterText(after, options);
  if (!originalText) return Boolean(canonicalText);
  return canonicalText.length >= originalText.length * 0.98;
};

module.exports = {
  canonicalizeChapterHtml,
  meaningfulChapterText,
  isSafeCanonicalChange,
  plainText,
};
