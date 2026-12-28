import { Link } from 'react-router-dom';
import convertToSlug from '~/utils/convertToSlug';
import CoverImage from '~/components/CoverImage';

function StoryItem({ story, variant = 'hot' }) {
  if (['hot', 'complete'].includes(variant)) {
    return (
      <article className="story-cover-card">
        <Link to={`/story/${story.id}`}>
          <CoverImage src={story.image} alt={story.storyname} />
          <span className={`story-status story-status--${variant}`}>{variant === 'complete' ? 'Full' : 'Hot'}</span>
        </Link>
        <h3><Link to={`/story/${story.id}`}>{story.storyname}</Link></h3>
        <p>{story.author}</p>
        <small>{story.latestChapterNum || story.chapterCount || 0} chương</small>
      </article>
    );
  }

  return (
    <article className="story-update-row">
      <div>
        <h3><Link to={`/story/${story.id}`}>{story.storyname}</Link></h3>
        <p>{story.author}</p>
      </div>
      <div className="story-update-row__types">
        {story.types?.slice(0, 2).map((type) => <Link key={type.id} to={`/category/${convertToSlug(type.story_type)}`}>{type.story_type}</Link>)}
      </div>
      <span className="story-update-row__status">{story.status?.story_status || 'Đang cập nhật'}</span>
      <Link className="story-update-row__chapter" to={`/story/${story.id}/chapter/${story.latestChapterNum || story.chapterCount || 1}`}>
        {story.latestChapterName || `Chương ${story.latestChapterNum || story.chapterCount || 0}`}
      </Link>
    </article>
  );
}

export default StoryItem;
