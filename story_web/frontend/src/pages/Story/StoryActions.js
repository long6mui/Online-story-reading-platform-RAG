import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBookOpen, faListUl, faRotateRight } from '@fortawesome/free-solid-svg-icons';

function StoryActions({ storyId, firstChapter, continueItem, onOpenContents, compact = false }) {
  const firstUrl = firstChapter ? `/story/${storyId}/chapter/${firstChapter.chapternum}` : null;
  const continueUrl = continueItem ? `/story/${storyId}/chapter/${continueItem.chapternum}` : null;

  return (
    <div className={`story-actions ${compact ? 'story-actions--compact' : ''}`}>
      {firstUrl ? (
        <Link className="story-action story-action--primary" to={firstUrl}>
          <FontAwesomeIcon icon={faBookOpen} /> Đọc truyện
        </Link>
      ) : (
        <button className="story-action story-action--primary" type="button" disabled>
          <FontAwesomeIcon icon={faBookOpen} /> Chưa có chương
        </button>
      )}
      {continueUrl && (
        <Link className="story-action story-action--continue" to={continueUrl}>
          <FontAwesomeIcon icon={faRotateRight} /> Đọc tiếp
        </Link>
      )}
      <button className="story-action story-action--contents" type="button" onClick={onOpenContents} disabled={!firstChapter}>
        <FontAwesomeIcon icon={faListUl} /> Mục lục
      </button>
    </div>
  );
}

export default StoryActions;
