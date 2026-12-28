import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faGear, faRotateLeft, faXmark } from '@fortawesome/free-solid-svg-icons';
import { DEFAULT_READER_PREFERENCES } from '~/utils/readerPreferences';
import './ReaderSettings.scss';

const backgrounds = [
  { value: 'cream', label: 'Kem' },
  { value: 'white', label: 'Trắng' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'dark', label: 'Tối' },
];

function ReaderSettings({ preferences, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const update = (field, value) => onChange({ ...preferences, [field]: value });

  return (
    <aside className={`reader-settings ${isOpen ? 'is-open' : ''}`}>
      <button
        className="reader-settings__toggle"
        type="button"
        aria-label={isOpen ? 'Đóng tùy chỉnh đọc' : 'Mở tùy chỉnh đọc'}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      >
        <FontAwesomeIcon icon={isOpen ? faXmark : faGear} />
        <span>Tùy chỉnh đọc</span>
      </button>

      {isOpen && (
        <div className="reader-settings__panel">
          <div className="reader-settings__heading">
            <strong>Tùy chỉnh đọc</strong>
            <button type="button" onClick={() => onChange({ ...DEFAULT_READER_PREFERENCES })}>
              <FontAwesomeIcon icon={faRotateLeft} /> Mặc định
            </button>
          </div>

          <label>
            Phông chữ
            <select value={preferences.fontFamily} onChange={(event) => update('fontFamily', event.target.value)}>
              <option value="serif">Noto Serif</option>
              <option value="sans">Noto Sans</option>
              <option value="system">Phông hệ thống</option>
            </select>
          </label>

          <label>
            <span>Cỡ chữ <strong>{preferences.fontSize}px</strong></span>
            <input type="range" min="16" max="30" step="1" value={preferences.fontSize} onChange={(event) => update('fontSize', event.target.value)} />
          </label>

          <label>
            <span>Giãn dòng <strong>{Number(preferences.lineHeight).toFixed(1)}</strong></span>
            <input type="range" min="1.4" max="2.2" step="0.1" value={preferences.lineHeight} onChange={(event) => update('lineHeight', event.target.value)} />
          </label>

          <label>
            <span>Độ rộng trang <strong>{preferences.contentWidth}px</strong></span>
            <input type="range" min="680" max="1100" step="40" value={preferences.contentWidth} onChange={(event) => update('contentWidth', event.target.value)} />
          </label>

          <fieldset>
            <legend>Màu nền đọc</legend>
            <div className="reader-settings__backgrounds">
              {backgrounds.map((item) => (
                <button
                  key={item.value}
                  className={`reader-background reader-background--${item.value} ${preferences.background === item.value ? 'is-active' : ''}`}
                  type="button"
                  aria-label={`Nền ${item.label}`}
                  aria-pressed={preferences.background === item.value}
                  onClick={() => update('background', item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </aside>
  );
}

export default ReaderSettings;
