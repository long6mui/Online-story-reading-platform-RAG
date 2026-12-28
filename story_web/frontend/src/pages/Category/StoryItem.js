import { Link } from 'react-router-dom';
import CoverImage from '~/components/CoverImage';

function StoryItem({ story }) {
  const latest = story.latestChapterNum || story.chapterCount || 0;
  return (
    <article className="category-story-card">
      <Link to={`/story/${story.id}`} className="category-story-card__cover"><CoverImage src={story.image} alt={story.storyname} /></Link>
      <div className="category-story-card__body">
        <span>{story.status?.story_status || 'Đang cập nhật'}</span>
        <h2><Link to={`/story/${story.id}`}>{story.storyname}</Link></h2>
        <p className="category-story-card__author">{story.author}</p>
        <p className="category-story-card__description">{story.content}</p>
        <div className="category-story-card__meta"><span>{latest} chương</span><span>{Number(story.num_views || 0).toLocaleString('vi-VN')} lượt xem</span><span>{Number(story.rating || 0).toFixed(1)}/5</span></div>
        {latest > 0 && <Link className="category-story-card__chapter" to={`/story/${story.id}/chapter/${latest}`}>{story.latestChapterName || `Đọc chương ${latest}`}</Link>}
      </div>
    </article>
  );
}

export default StoryItem;
