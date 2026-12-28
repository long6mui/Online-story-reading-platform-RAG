const crypto = require("crypto");
const { decode } = require("html-entities");

const stripHtml = (value = "") => decode(String(value))
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const chunkText = (value, maxTokens = 800, overlapTokens = 120) => {
  const text = stripHtml(value);
  if (!text) return [];
  const maxChars = Math.max(400, maxTokens * 4);
  const overlapChars = Math.min(maxChars - 1, Math.max(0, overlapTokens * 4));
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(text.length, start + maxChars);
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > start + Math.floor(maxChars * 0.6)) end = boundary;
    }
    chunks.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlapChars);
  }
  return chunks.filter(Boolean);
};

const contentHash = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

const stablePointId = (...parts) => {
  const hex = contentHash(parts.join(":")).slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ["8", "9", "a", "b"][Number.parseInt(hex[16], 16) % 4];
  return `${hex.slice(0, 8).join("")}-${hex.slice(8, 12).join("")}-${hex.slice(12, 16).join("")}-${hex.slice(16, 20).join("")}-${hex.slice(20).join("")}`;
};

module.exports = { stripHtml, chunkText, contentHash, stablePointId };
