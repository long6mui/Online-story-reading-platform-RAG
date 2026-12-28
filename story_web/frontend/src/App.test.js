import sanitizeStoryContent from './utils/sanitizeStoryContent';
import normalizeChapterContent from './utils/normalizeChapterContent';
import { fireEvent, render, screen } from '@testing-library/react';
import ReaderSettings from './components/ReaderSettings/ReaderSettings';
import {
  DEFAULT_READER_PREFERENCES,
  loadReaderPreferences,
  normalizeReaderPreferences,
  READER_PREFERENCES_KEY,
  saveReaderPreferences,
} from './utils/readerPreferences';

test('sanitizes unsafe story HTML', () => {
  const result = sanitizeStoryContent('<script>alert(1)</script><strong>Safe</strong>');
  expect(result).not.toContain('<script>');
  expect(result).toContain('<strong>Safe</strong>');
});

test('normalizes plain text and imported chapter HTML to consistent paragraphs', () => {
  const plain = normalizeChapterContent('Đoạn một.\n\nĐoạn hai.');
  expect(plain).toBe('<p>Đoạn một.</p><p>Đoạn hai.</p>');

  const imported = normalizeChapterContent(
    '<p>&nbsp;</p><h2>Chương 1: Bắt đầu</h2><p>DTV-EBOOK.com.vn</p><div><p>Nội dung.</p></div><script>bad()</script>',
    { chapterName: 'Bắt đầu', chapterNum: 1 },
  );
  expect(imported).toContain('<p>Nội dung.</p>');
  expect(imported).not.toContain('DTV-EBOOK');
  expect(imported).not.toContain('<h2>');
  expect(imported).not.toContain('<script>');
});

test('reader preferences are clamped, persisted and recover from invalid storage', () => {
  localStorage.clear();
  expect(loadReaderPreferences()).toEqual(DEFAULT_READER_PREFERENCES);

  const saved = saveReaderPreferences({
    fontFamily: 'sans',
    fontSize: 99,
    lineHeight: 1,
    contentWidth: 5000,
    background: 'dark',
  });
  expect(saved).toEqual({
    fontFamily: 'sans',
    fontSize: 30,
    lineHeight: 1.4,
    contentWidth: 1100,
    background: 'dark',
  });
  expect(loadReaderPreferences()).toEqual(saved);

  localStorage.setItem(READER_PREFERENCES_KEY, '{bad json');
  expect(loadReaderPreferences()).toEqual(DEFAULT_READER_PREFERENCES);
  expect(normalizeReaderPreferences({ fontFamily: 'unknown' }).fontFamily).toBe('serif');
});

test('reader settings opens and emits font-size changes and reset', () => {
  const onChange = jest.fn();
  render(<ReaderSettings preferences={DEFAULT_READER_PREFERENCES} onChange={onChange} />);

  fireEvent.click(screen.getByRole('button', { name: 'Mở tùy chỉnh đọc' }));
  fireEvent.change(screen.getByLabelText(/Cỡ chữ/), { target: { value: '24' } });
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_READER_PREFERENCES, fontSize: '24' });

  fireEvent.click(screen.getByRole('button', { name: /Mặc định/ }));
  expect(onChange).toHaveBeenCalledWith(DEFAULT_READER_PREFERENCES);
});
