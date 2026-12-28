import DOMPurify from 'dompurify';

export default function sanitizeStoryDescription(content) {
  if (!content) return 'Nội dung đang cập nhật';

  const source = String(content);
  const processed = /<\/?[a-z][\s\S]*>/i.test(source)
    ? source
    : `<p>${source
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\n\n/g, '</p><p>')
      .replace(/\n/g, '<br>')}</p>`;

  return DOMPurify.sanitize(processed, {
    ALLOWED_TAGS: ['p', 'br', 'em', 'strong', 'i', 'b', 'u'],
    ALLOWED_ATTR: [],
  });
}
