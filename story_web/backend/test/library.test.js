const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const {
  parseEpub, inspectBook, cleanChapterHtml, normalizeEntryPath,
} = require("../src/services/imports/epubParser");
const {
  analyzeText, normalizeNfc, repairMojibake, suspiciousScore,
} = require("../src/utils/textNormalization");
const {
  canonicalizeChapterHtml, isSafeCanonicalChange,
} = require("../src/utils/chapterContent");

const createEpub = ({ withContainer = true, includeContents = false } = {}) => {
  const target = path.join(os.tmpdir(), `story-import-${Date.now()}-${Math.random()}.epub`);
  const zip = new AdmZip();
  if (withContainer) {
    zip.addFile("META-INF/container.xml", Buffer.from(`<?xml version="1.0"?>
      <container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`));
  }
  zip.addFile("OEBPS/content.opf", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
    <package xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata><dc:title>Truyện EPUB</dc:title><dc:creator>Tác giả</dc:creator><meta name="cover" content="cover"/></metadata>
      <manifest>
        <item id="cover" href="cover.jpg" media-type="image/jpeg"/>
        ${includeContents ? '<item id="toc" href="contents.xhtml" media-type="application/xhtml+xml"/>' : ""}
        <item id="c1" href="chapter-1.xhtml" media-type="application/xhtml+xml"/>
        <item id="c2" href="chapter-2.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine>${includeContents ? '<itemref idref="toc"/>' : ""}<itemref idref="c1"/><itemref idref="c2"/></spine>
    </package>`));
  zip.addFile("OEBPS/cover.jpg", Buffer.from("fake-image"));
  if (includeContents) zip.addFile("OEBPS/contents.xhtml", Buffer.from("<html><body><h1>Mục Lục</h1></body></html>"));
  zip.addFile("OEBPS/chapter-1.xhtml", Buffer.from("<html><body><h1>Chương 1</h1><p>Nội dung một.</p><script>bad()</script></body></html>"));
  zip.addFile("OEBPS/chapter-2.xhtml", Buffer.from("<html><body><h2>Chương 2</h2><p>Nội dung hai.</p></body></html>"));
  zip.writeZip(target);
  return target;
};

test("Unicode normalization keeps valid Vietnamese and repairs certain mojibake", () => {
  assert.equal(normalizeNfc("đa\u0302\u0300u"), "đầu");
  assert.equal(suspiciousScore("Ă Ơ Ư Đ đầu Kiếm Lai"), 0);
  assert.equal(analyzeText("Ă Ơ Ư Đ đầu Kiếm Lai").ambiguous, false);
  assert.equal(repairMojibake("LuÃ¢n Há»“i Nháº¡c ViÃªn"), "Luân Hồi Nhạc Viên");
  assert.equal(analyzeText("KhÃ´ng rÃµ\u0081").ambiguous, true);
});

test("EPUB parser reads spine order, metadata, cover and skips contents", async () => {
  const file = createEpub({ includeContents: true });
  try {
    const parsed = await parseEpub(file);
    assert.equal(parsed.metadata.title, "Truyện EPUB");
    assert.equal(parsed.chapters.length, 2);
    assert.equal(parsed.chapters[0].chaptername, "Chương 1");
    assert.equal(parsed.chapters[0].content.includes("<script>"), false);
    assert.equal(parsed.preview.hasCover, true);
    assert.equal(parsed.preview.skippedCount, 1);
  } finally {
    fs.unlinkSync(file);
  }
});

test("EPUB missing container uses its single OPF", async () => {
  const file = createEpub({ withContainer: false });
  try {
    const parsed = await inspectBook(file);
    assert.equal(parsed.preview.chapterCount, 2);
    assert.equal(parsed.sourceFormat, "epub");
  } finally {
    fs.unlinkSync(file);
  }
});

test("TXT disguised with an EPUB extension is detected and split by chapter", async () => {
  const file = path.join(os.tmpdir(), `story-text-${Date.now()}.epub`);
  fs.writeFileSync(file, "Lời mở đầu\n\nChương 10: Bắt đầu\nNội dung A\n\nChương 11: Tiếp tục\nNội dung B", "utf8");
  try {
    const parsed = await parseEpub(file);
    assert.equal(parsed.sourceFormat, "txt");
    assert.deepEqual(parsed.chapters.map((chapter) => chapter.chapternum), [10, 11]);
  } finally {
    fs.unlinkSync(file);
  }
});

test("Book helpers reject unsafe paths and strip active content", () => {
  assert.throws(() => normalizeEntryPath("../secret"), /không an toàn/);
  assert.equal(cleanChapterHtml("<p>Đọc được</p><iframe src='x'></iframe>"), "<p>Đọc được</p>");
});

test("Chapter canonicalizer removes safe import noise without losing prose", () => {
  const source = "<p>&nbsp;</p><h2>Chương 1: Bắt đầu</h2><p>DTV-EBOOK.com.vn</p><div><p>Nội dung chính.</p></div><script>bad()</script>";
  const options = { chapterName: "Bắt đầu", chapterNum: 1 };
  const result = canonicalizeChapterHtml(source, options);
  assert.equal(result, "<p>Nội dung chính.</p>");
  assert.equal(isSafeCanonicalChange(source, result, options), true);
});

test("Chapter canonicalizer preserves formatting and rejects destructive changes", () => {
  const source = "<p>Một đoạn <strong>quan trọng</strong>.</p><blockquote>Lời dẫn</blockquote>";
  const result = canonicalizeChapterHtml(source);
  assert.match(result, /<strong>quan trọng<\/strong>/);
  assert.match(result, /<blockquote>Lời dẫn<\/blockquote>/);
  assert.equal(isSafeCanonicalChange(source, "<p>Mất nội dung</p>"), false);
});
