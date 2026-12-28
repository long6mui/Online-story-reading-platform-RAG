import DOMPurify from 'dompurify';

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'HR']);
const EMPTY_BLOCK_SELECTOR = 'p, div, h1, h2, h3, h4, h5, h6, blockquote, li';
const WATERMARK_PATTERN = /^(?:www\.)?dtv-ebook(?:\.com\.vn|-tien\.com)?[.!]?$/i;

const normalizeComparableText = (value) => String(value || '')
  .normalize('NFC')
  .replace(/\u00a0/g, ' ')
  .replace(/\s+/g, ' ')
  .replace(/[“”"'`]/g, '')
  .replace(/[.:,\-–—]+$/g, '')
  .trim()
  .toLocaleLowerCase('vi');

const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

const plainTextToParagraphs = (content) => String(content || '')
  .normalize('NFC')
  .replace(/\r\n?/g, '\n')
  .replace(/\u00a0/g, ' ')
  .split(/\n\s*\n+/)
  .map((paragraph) => paragraph.trim())
  .filter(Boolean)
  .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
  .join('');

const unwrapElement = (element) => {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
};

const wrapDirectTextNodes = (container) => {
  [...container.childNodes].forEach((node) => {
    if (node.nodeType !== 3 || !node.textContent.trim()) return;
    const paragraph = document.createElement('p');
    paragraph.textContent = node.textContent.trim();
    container.replaceChild(paragraph, node);
  });
};

const normalizeStructure = (container) => {
  [...container.querySelectorAll('div')].reverse().forEach((element) => {
    const hasBlockChild = [...element.children].some((child) => BLOCK_TAGS.has(child.tagName));
    if (hasBlockChild) {
      unwrapElement(element);
      return;
    }
    const paragraph = document.createElement('p');
    while (element.firstChild) paragraph.appendChild(element.firstChild);
    element.replaceWith(paragraph);
  });

  [...container.querySelectorAll('span')].forEach(unwrapElement);
  wrapDirectTextNodes(container);
};

const removeNoise = (container, { chapterName, chapterNum } = {}) => {
  [...container.querySelectorAll(EMPTY_BLOCK_SELECTOR)].forEach((element) => {
    const text = normalizeComparableText(element.textContent);
    if (!text && !element.querySelector('img')) element.remove();
  });

  [...container.querySelectorAll(EMPTY_BLOCK_SELECTOR)].forEach((element) => {
    if (WATERMARK_PATTERN.test(normalizeComparableText(element.textContent))) element.remove();
  });

  const firstBlock = container.querySelector('h1, h2, h3, h4, h5, h6, p');
  if (!firstBlock) return;

  const firstText = normalizeComparableText(firstBlock.textContent);
  const name = normalizeComparableText(chapterName);
  const number = Number(chapterNum);
  const candidates = new Set([name]);
  if (name && Number.isFinite(number)) {
    candidates.add(normalizeComparableText(`Chương ${number}: ${chapterName}`));
    candidates.add(normalizeComparableText(`Chương ${number} ${chapterName}`));
  }
  if (firstText && candidates.has(firstText)) firstBlock.remove();
};

export default function normalizeChapterContent(content, options = {}) {
  if (!content) return '<p>Nội dung đang cập nhật</p>';

  const source = String(content).normalize('NFC');
  const html = /<\/?[a-z][\s\S]*>/i.test(source) ? source : plainTextToParagraphs(source);
  const safeHtml = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'br', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'em', 'strong', 'i', 'b', 'u', 'blockquote', 'ul', 'ol', 'li', 'hr', 'img',
    ],
    ALLOWED_ATTR: ['src', 'alt', 'title', 'width', 'height'],
  });

  const container = document.createElement('div');
  container.innerHTML = safeHtml;
  normalizeStructure(container);
  removeNoise(container, options);

  return DOMPurify.sanitize(container.innerHTML, {
    ALLOWED_TAGS: [
      'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'em', 'strong', 'i', 'b', 'u', 'blockquote', 'ul', 'ol', 'li', 'hr', 'img',
    ],
    ALLOWED_ATTR: ['src', 'alt', 'title', 'width', 'height'],
  }) || '<p>Nội dung đang cập nhật</p>';
}
