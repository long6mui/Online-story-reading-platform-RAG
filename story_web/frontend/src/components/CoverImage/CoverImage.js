import { useEffect, useState } from 'react';
import './CoverImage.scss';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000';

const resolveImage = (src) => {
  if (!src) return '';
  return src.startsWith('/uploads/') ? `${BACKEND_URL}${src}` : src;
};

function CoverImage({ src, alt, className = '' }) {
  const [failed, setFailed] = useState(!src);
  useEffect(() => setFailed(!src), [src]);

  return (
    <div className={`cover-image ${className} ${failed ? 'cover-image--empty' : ''}`}>
      {!failed && (
        <img
          src={resolveImage(src)}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
      {failed && <span>Chưa có ảnh bìa</span>}
    </div>
  );
}

export default CoverImage;
