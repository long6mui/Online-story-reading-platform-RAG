const iconv = require("iconv-lite");

const LEGACY_ENCODINGS = ["windows-1252", "windows-1258", "latin1"];
const reverseMaps = new Map(LEGACY_ENCODINGS.map((encoding) => {
  const map = new Map();
  for (let byte = 0; byte < 256; byte += 1) {
    const character = iconv.decode(Buffer.from([byte]), encoding);
    if (character && character !== "\uFFFD" && !map.has(character)) map.set(character, byte);
  }
  return [encoding, map];
}));

const MOJIBAKE_PATTERNS = [
  /\uFFFD/g,
  /[\u0080-\u009F]/g,
  /(?:Ä.|Å.|Æ.|áº.|á».|â€.|â€™|â€œ|â€�|â€“|â€”|Ä‘|Æ¡|Æ°)/g,
  /Ã(?:[\u0080-\u00BF]|€)/g,
  /Â[\u0080-\u00BF]/g,
  /Ă(?:[\u00A0-\u00BF]|€)/g,
];

const normalizeNfc = (value) => (
  typeof value === "string" ? value.normalize("NFC") : value
);

const suspiciousScore = (value) => MOJIBAKE_PATTERNS.reduce(
  (score, pattern) => score + (String(value || "").match(pattern) || []).length,
  0,
);

const decodeLegacyUtf8 = (value, encoding, decompose = false) => {
  const reverseMap = reverseMaps.get(encoding);
  const bytes = [];
  const source = decompose
    ? String(value || "").normalize("NFD")
    : String(value || "");
  for (const character of source) {
    if (reverseMap.has(character)) bytes.push(reverseMap.get(character));
    else if (character.codePointAt(0) <= 255) bytes.push(character.codePointAt(0));
    else return null;
  }
  const repaired = Buffer.from(bytes).toString("utf8");
  return repaired.includes("\uFFFD") ? null : repaired;
};

const repairMojibake = (value) => {
  let current = normalizeNfc(String(value || ""));
  for (let round = 0; round < 3; round += 1) {
    const currentScore = suspiciousScore(current);
    if (currentScore === 0) break;
    const candidates = LEGACY_ENCODINGS
      .flatMap((encoding) => [
        decodeLegacyUtf8(current, encoding),
        ...(encoding === "windows-1258" ? [decodeLegacyUtf8(current, encoding, true)] : []),
      ])
      .filter(Boolean)
      .map(normalizeNfc)
      .filter((candidate) => candidate !== current && suspiciousScore(candidate) < currentScore)
      .sort((left, right) => suspiciousScore(left) - suspiciousScore(right));
    if (!candidates.length) break;
    current = candidates[0];
  }
  return normalizeNfc(current);
};

const analyzeText = (value) => {
  if (typeof value !== "string") return { original: value, safeValue: value, changed: false, ambiguous: false };
  const nfc = normalizeNfc(value);
  const repaired = repairMojibake(nfc);
  const safeValue = suspiciousScore(repaired) < suspiciousScore(nfc) ? repaired : nfc;
  return {
    original: value,
    safeValue,
    changed: safeValue !== value,
    ambiguous: suspiciousScore(safeValue) > 0,
    beforeScore: suspiciousScore(value),
    afterScore: suspiciousScore(safeValue),
  };
};

const normalizeImportedText = (value) => (
  typeof value === "string" ? analyzeText(value).safeValue : value
);

const repairFilename = (value) => normalizeImportedText(value);

module.exports = {
  normalizeNfc,
  suspiciousScore,
  repairMojibake,
  analyzeText,
  normalizeImportedText,
  repairFilename,
};
