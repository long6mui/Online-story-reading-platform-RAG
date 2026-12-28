const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const Seven = require("node-7z");
const sevenBin = require("7zip-bin");
const { XMLParser } = require("fast-xml-parser");
const { encode } = require("html-entities");
const iconv = require("iconv-lite");
const { normalizeImportedText, repairFilename, suspiciousScore } = require("../../utils/textNormalization");
const { canonicalizeChapterHtml, plainText } = require("../../utils/chapterContent");

const MAX_FILE_SIZE = 250 * 1024 * 1024;
const MAX_EXTRACTED_SIZE = 1024 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 20000;
const MAX_CHAPTERS = 20000;
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true });
const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const posix = path.posix;

class BookImportError extends Error {
  constructor(message, code = "IMPORT_INVALID_FILE") {
    super(message);
    this.name = "BookImportError";
    this.code = code;
  }
}

const normalizeEntryPath = (value) => {
  const normalized = posix.normalize(String(value || "").replace(/\\/g, "/")).replace(/^\/+/, "");
  if (!normalized || normalized.startsWith("../") || normalized.includes("/../") || /^[A-Za-z]:/.test(normalized)) {
    throw new BookImportError("Archive chứa đường dẫn không an toàn", "IMPORT_UNSAFE_PATH");
  }
  return normalized;
};

const resolveEntryPath = (base, href) => normalizeEntryPath(posix.join(posix.dirname(base), String(href || "").split("#")[0]));

const textValue = (value) => {
  if (Array.isArray(value)) return textValue(value[0]);
  if (typeof value === "string") return normalizeImportedText(value.trim());
  if (value && typeof value === "object") return normalizeImportedText(String(value["#text"] || "").trim());
  return "";
};

const cleanChapterHtml = (content, options = {}) => canonicalizeChapterHtml(content, options);

const chapterTitle = (html, fallback) => {
  const heading = String(html || "").match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  return plainText(heading?.[1] || fallback).slice(0, 255) || fallback;
};

const decodeBuffer = (buffer, declaration = "") => {
  if (!Buffer.isBuffer(buffer)) return normalizeImportedText(String(buffer || ""));
  if (buffer.subarray(0, 3).equals(Buffer.from([0xEF, 0xBB, 0xBF]))) {
    return normalizeImportedText(buffer.subarray(3).toString("utf8"));
  }
  if (buffer.subarray(0, 2).equals(Buffer.from([0xFF, 0xFE]))) {
    return normalizeImportedText(iconv.decode(buffer.subarray(2), "utf16-le"));
  }
  if (buffer.subarray(0, 2).equals(Buffer.from([0xFE, 0xFF]))) {
    return normalizeImportedText(iconv.decode(buffer.subarray(2), "utf16-be"));
  }
  const ascii = buffer.subarray(0, 1024).toString("ascii");
  const declared = `${declaration} ${ascii}`.match(/(?:encoding|charset)\s*=\s*["']?\s*([A-Za-z0-9_-]+)/i)?.[1];
  const encodings = [...new Set([declared, "utf8", "windows-1258", "windows-1252"].filter(Boolean))];
  const candidates = encodings.map((encoding) => {
    try {
      const value = normalizeImportedText(iconv.decode(buffer, encoding));
      return { value, score: suspiciousScore(value) + (value.match(/\uFFFD/g) || []).length * 10 };
    } catch {
      return null;
    }
  }).filter(Boolean).sort((left, right) => left.score - right.score);
  return candidates[0]?.value || normalizeImportedText(buffer.toString("utf8"));
};

const bodyFromDocument = (raw) => raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || raw;
const extractNumericChapter = (title) => Number(
  String(title || "").match(/(?:ch(?:ương|uong)|chapter)\s*[:.-]?\s*(\d{1,7})/i)?.[1],
) || null;

const shouldSkipDocument = ({ sourcePath, properties, id, title, content }) => {
  const marker = `${sourcePath} ${properties} ${id}`.toLowerCase();
  if (/(?:^|[\/_.\s-])(nav|toc|contents?|cover|jacket|titlepage|title-page|copyright|notes?|endnotes?|acknowledgements?|introduction|foreword|preface|dtv-ebook(?:-tien)?)(?:[\/_.\s-]|$)/.test(marker)) return true;
  const normalizedTitle = plainText(title).toLowerCase();
  const normalizedContent = plainText(content).toLowerCase();
  return /^(mục lục|muc luc|table of contents|contents|navigation|trang bìa|trang bia)$/.test(normalizedTitle)
    || /^(mục lục|muc luc|table of contents|contents|navigation)$/.test(normalizedContent);
};

const detectSourceFormat = async (filePath) => {
  const stat = await fs.promises.stat(filePath);
  if (stat.size > MAX_FILE_SIZE) throw new BookImportError("File vượt quá giới hạn 250 MB", "IMPORT_FILE_TOO_LARGE");
  const handle = await fs.promises.open(filePath, "r");
  const signature = Buffer.alloc(8);
  await handle.read(signature, 0, signature.length, 0);
  await handle.close();
  if (signature.subarray(0, 4).equals(Buffer.from([0x50, 0x4B, 0x03, 0x04]))) return "epub";
  if (signature.subarray(0, 6).equals(Buffer.from([0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]))) return "7z";
  if (signature.includes(0)) throw new BookImportError("Không nhận diện được định dạng sách", "IMPORT_UNSUPPORTED_FORMAT");
  return "txt";
};

const readArchiveEntries = (filePath) => new Promise((resolve, reject) => {
  const entries = [];
  const stream = Seven.list(filePath, { $bin: sevenBin.path7za, techInfo: true, charset: "UTF-8" });
  stream.on("data", (entry) => entries.push(entry));
  stream.on("error", reject);
  stream.on("end", () => resolve(entries));
});

const extractSingleArchive = async (filePath) => {
  const entries = await readArchiveEntries(filePath);
  const files = [...new Map(entries
    .filter((entry) => entry.file && !String(entry.attributes || entry.techInfo?.get?.("Attributes") || "").startsWith("D"))
    .map((entry) => [entry.file, entry])).values()];
  if (files.length !== 1) {
    throw new BookImportError("Archive 7z phải chứa đúng một file EPUB hoặc TXT", "IMPORT_7Z_FILE_COUNT");
  }
  const internalPath = normalizeEntryPath(files[0].file);
  if (String(files[0].techInfo?.get?.("Encrypted") || "-") === "+") {
    throw new BookImportError("Không hỗ trợ archive 7z có mật khẩu", "IMPORT_7Z_ENCRYPTED");
  }
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "story-import-"));
  await new Promise((resolve, reject) => {
    const stream = Seven.extractFull(filePath, tempDir, { $bin: sevenBin.path7za, charset: "UTF-8", yes: true });
    stream.on("error", reject);
    stream.on("end", resolve);
  });
  const extractedPath = path.resolve(tempDir, internalPath);
  if (!extractedPath.startsWith(path.resolve(tempDir) + path.sep)) {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
    throw new BookImportError("Archive chứa đường dẫn không an toàn", "IMPORT_UNSAFE_PATH");
  }
  return { extractedPath, tempDir, originalName: repairFilename(path.basename(internalPath)) };
};

const prepareEpub = async (filePath, sourceFormat = "epub") => {
  let zip;
  try {
    zip = new AdmZip(filePath);
  } catch (error) {
    throw new BookImportError(`ZIP/EPUB bị hỏng: ${error.message}`, "IMPORT_ZIP_CORRUPT");
  }
  const entries = zip.getEntries();
  if (entries.length > MAX_ARCHIVE_ENTRIES) throw new BookImportError("EPUB chứa quá nhiều file", "IMPORT_TOO_MANY_ENTRIES");
  const totalSize = entries.reduce((sum, entry) => sum + Number(entry.header?.size || 0), 0);
  if (totalSize > MAX_EXTRACTED_SIZE) throw new BookImportError("Dung lượng EPUB sau giải nén vượt quá 1 GB", "IMPORT_EXTRACTED_TOO_LARGE");
  const byName = new Map(entries.filter((entry) => !entry.isDirectory).map((entry) => [normalizeEntryPath(entry.entryName), entry]));
  const readBuffer = (name) => {
    const entry = byName.get(normalizeEntryPath(name));
    if (!entry) throw new BookImportError(`Thiếu file trong EPUB: ${name}`, "IMPORT_EPUB_MISSING_ENTRY");
    return entry.getData();
  };
  const readText = (name) => decodeBuffer(readBuffer(name));

  let opfPath;
  if (byName.has("META-INF/container.xml")) {
    const container = xml.parse(readText("META-INF/container.xml"));
    opfPath = asArray(container?.container?.rootfiles?.rootfile)[0]?.["@_full-path"];
  } else {
    const opfEntries = [...byName.keys()].filter((name) => name.toLowerCase().endsWith(".opf"));
    if (opfEntries.length === 1) opfPath = opfEntries[0];
    else throw new BookImportError("EPUB thiếu META-INF/container.xml và không tìm thấy đúng một file OPF", "IMPORT_EPUB_MISSING_OPF");
  }
  if (!opfPath) throw new BookImportError("Không tìm thấy package document của EPUB", "IMPORT_EPUB_MISSING_OPF");
  opfPath = normalizeEntryPath(opfPath);
  const packageDoc = xml.parse(readText(opfPath))?.package;
  if (!packageDoc) throw new BookImportError("Package document EPUB không hợp lệ", "IMPORT_EPUB_INVALID_OPF");

  const metadataNode = packageDoc.metadata || {};
  const manifestItems = asArray(packageDoc.manifest?.item);
  const manifestById = new Map(manifestItems.map((item) => [item["@_id"], item]));
  const spineRefs = asArray(packageDoc.spine?.itemref);
  if (!spineRefs.length) throw new BookImportError("EPUB không có spine chứa chương", "IMPORT_EPUB_EMPTY_SPINE");

  const descriptors = [];
  const skipped = [];
  for (const ref of spineRefs) {
    const item = manifestById.get(ref["@_idref"]);
    const mediaType = String(item?.["@_media-type"] || "");
    if (!item || !/html|xhtml/i.test(mediaType)) continue;
    const sourcePath = resolveEntryPath(opfPath, item["@_href"]);
    const raw = readText(sourcePath);
    const body = bodyFromDocument(raw);
    const title = chapterTitle(body, repairFilename(path.basename(sourcePath, path.extname(sourcePath))));
    if (shouldSkipDocument({
      sourcePath,
      properties: item["@_properties"],
      id: item["@_id"],
      title,
      content: title,
    })) {
      skipped.push({ sourcePath, title, reason: "Trang bìa, mục lục hoặc điều hướng" });
      continue;
    }
    descriptors.push({
      sourcePath,
      title,
      sourceNumber: extractNumericChapter(title),
    });
    if (descriptors.length > MAX_CHAPTERS) throw new BookImportError("Sách có hơn 20.000 chương", "IMPORT_TOO_MANY_CHAPTERS");
  }
  if (!descriptors.length) throw new BookImportError("Không tìm thấy chương có thể đọc trong EPUB", "IMPORT_NO_CHAPTERS");

  const numericNumbers = descriptors.map((item) => item.sourceNumber);
  const useSourceNumbers = numericNumbers.every(Boolean) && new Set(numericNumbers).size === numericNumbers.length;
  descriptors.forEach((descriptor, index) => {
    descriptor.chapternum = useSourceNumbers ? descriptor.sourceNumber : index + 1;
  });

  const coverId = asArray(metadataNode?.meta).find((item) => item?.["@_name"] === "cover")?.["@_content"];
  const coverItem = manifestById.get(coverId)
    || manifestItems.find((item) => String(item?.["@_properties"] || "").includes("cover-image"));
  let cover = null;
  if (coverItem) {
    const coverPath = resolveEntryPath(opfPath, coverItem["@_href"]);
    const extension = path.extname(coverPath).toLowerCase();
    if (byName.has(coverPath) && [".jpg", ".jpeg", ".png", ".webp"].includes(extension)) {
      cover = { buffer: readBuffer(coverPath), extension };
    }
  }

  const title = textValue(metadataNode.title) || repairFilename(path.basename(filePath, path.extname(filePath)));
  const author = textValue(metadataNode.creator) || "Chưa rõ tác giả";
  const readChapter = async (descriptor) => {
    const raw = readText(descriptor.sourcePath);
    const body = bodyFromDocument(raw);
    const name = chapterTitle(body, descriptor.title || `Chương ${descriptor.chapternum}`);
    const content = cleanChapterHtml(body, { chapterName: name, chapterNum: descriptor.chapternum });
    return {
      chapternum: descriptor.chapternum,
      chaptername: name,
      content,
      sourcePath: descriptor.sourcePath,
    };
  };
  return {
    sourceFormat,
    innerFormat: "epub",
    metadata: {
      title,
      author,
      language: textValue(metadataNode.language) || null,
      description: textValue(metadataNode.description) || `Truyện nhập từ EPUB: ${title}`,
    },
    descriptors,
    skipped,
    cover,
    readChapter,
    cleanup: async () => {},
  };
};

const prepareTxt = async (filePath, sourceFormat = "txt") => {
  const buffer = await fs.promises.readFile(filePath);
  const text = decodeBuffer(buffer);
  const headingPattern = /^(?:\s*#*\s*)?(?:(?:ch(?:ương|uong)|chapter)\s*[:.\-]?\s*(\d{1,7})\b[^\r\n]*)$/gimu;
  const matches = [...text.matchAll(headingPattern)];
  if (!matches.length) {
    throw new BookImportError("File là TXT nhưng không tìm thấy tiêu đề dạng “Chương ...”", "IMPORT_TXT_NO_CHAPTER_HEADINGS");
  }
  const descriptors = matches.map((match, index) => ({
    sourcePath: `txt:${index + 1}`,
    title: normalizeImportedText(match[0].trim()).slice(0, 255),
    sourceNumber: Number(match[1]) || null,
    start: match.index + match[0].length,
    end: index + 1 < matches.length ? matches[index + 1].index : text.length,
  }));
  const numbers = descriptors.map((item) => item.sourceNumber);
  const useSourceNumbers = numbers.every(Boolean) && new Set(numbers).size === numbers.length;
  descriptors.forEach((descriptor, index) => {
    descriptor.chapternum = useSourceNumbers ? descriptor.sourceNumber : index + 1;
  });
  const preface = text.slice(0, matches[0].index).trim();
  const skipped = preface ? [{ sourcePath: "txt:preface", title: "Phần mở đầu", reason: "Nội dung trước chương đầu" }] : [];
  const readChapter = async (descriptor) => {
    const raw = normalizeImportedText(text.slice(descriptor.start, descriptor.end).trim());
    const content = cleanChapterHtml(
      raw.split(/\r?\n\s*\r?\n/).filter(Boolean)
        .map((paragraph) => `<p>${encode(paragraph.replace(/\r?\n/g, " "))}</p>`).join(""),
      { chapterName: descriptor.title, chapterNum: descriptor.chapternum },
    );
    return {
      chapternum: descriptor.chapternum,
      chaptername: descriptor.title,
      content,
      sourcePath: descriptor.sourcePath,
    };
  };
  const title = repairFilename(path.basename(filePath, path.extname(filePath)));
  return {
    sourceFormat,
    innerFormat: "txt",
    metadata: {
      title,
      author: "Chưa rõ tác giả",
      language: "vi",
      description: `Truyện nhập từ TXT: ${title}`,
    },
    descriptors,
    skipped,
    cover: null,
    readChapter,
    cleanup: async () => {},
  };
};

const prepareBook = async (filePath, { sourceFormat: requestedFormat } = {}) => {
  const detected = requestedFormat || await detectSourceFormat(filePath);
  if (detected === "epub") return prepareEpub(filePath, "epub");
  if (detected === "txt") return prepareTxt(filePath, "txt");
  if (detected === "7z") {
    const extracted = await extractSingleArchive(filePath);
    try {
      const innerFormat = await detectSourceFormat(extracted.extractedPath);
      if (!["epub", "txt"].includes(innerFormat)) {
        throw new BookImportError("Archive 7z không chứa EPUB hoặc TXT", "IMPORT_7Z_UNSUPPORTED_CONTENT");
      }
      const prepared = innerFormat === "epub"
        ? await prepareEpub(extracted.extractedPath, "7z")
        : await prepareTxt(extracted.extractedPath, "7z");
      prepared.archiveEntryName = extracted.originalName;
      prepared.cleanup = () => fs.promises.rm(extracted.tempDir, { recursive: true, force: true });
      return prepared;
    } catch (error) {
      await fs.promises.rm(extracted.tempDir, { recursive: true, force: true });
      throw error;
    }
  }
  throw new BookImportError("Không hỗ trợ định dạng file này", "IMPORT_UNSUPPORTED_FORMAT");
};

const inspectBook = async (filePath, options = {}) => {
  const prepared = await prepareBook(filePath, options);
  try {
    const first = prepared.descriptors[0];
    const last = prepared.descriptors[prepared.descriptors.length - 1];
    return {
      sourceFormat: prepared.sourceFormat,
      metadata: prepared.metadata,
      cover: prepared.cover,
      skipped: prepared.skipped,
      preview: {
        title: prepared.metadata.title,
        author: prepared.metadata.author,
        chapterCount: prepared.descriptors.length,
        firstChapter: first.title,
        lastChapter: last.title,
        hasCover: Boolean(prepared.cover),
        sourceFormat: prepared.sourceFormat,
        innerFormat: prepared.innerFormat,
        skippedItems: prepared.skipped.slice(0, 100),
        skippedCount: prepared.skipped.length,
      },
    };
  } finally {
    await prepared.cleanup();
  }
};

const parseEpub = async (filePath, { includeContent = true } = {}) => {
  const prepared = await prepareBook(filePath);
  try {
    const chapters = [];
    for (const descriptor of prepared.descriptors) {
      const chapter = includeContent
        ? await prepared.readChapter(descriptor)
        : {
          chapternum: descriptor.chapternum,
          chaptername: descriptor.title,
          sourcePath: descriptor.sourcePath,
        };
      chapters.push(chapter);
    }
    return {
      sourceFormat: prepared.sourceFormat,
      metadata: prepared.metadata,
      chapters,
      cover: prepared.cover,
      skipped: prepared.skipped,
      preview: {
        title: prepared.metadata.title,
        author: prepared.metadata.author,
        chapterCount: chapters.length,
        firstChapter: chapters[0].chaptername,
        lastChapter: chapters[chapters.length - 1].chaptername,
        hasCover: Boolean(prepared.cover),
        sourceFormat: prepared.sourceFormat,
        innerFormat: prepared.innerFormat,
        skippedItems: prepared.skipped.slice(0, 100),
        skippedCount: prepared.skipped.length,
      },
    };
  } finally {
    await prepared.cleanup();
  }
};

module.exports = {
  BookImportError,
  detectSourceFormat,
  prepareBook,
  inspectBook,
  parseEpub,
  cleanChapterHtml,
  chapterTitle,
  normalizeEntryPath,
  decodeBuffer,
};
