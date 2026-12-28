import { Link } from 'react-router-dom';
import CoverImage from '~/components/CoverImage';

function RelatedStories({ data, loading }) {
  if (loading) {
    return <section className="related-stories"><p className="related-stories__state">Đang tải gợi ý truyện liên quan...</p></section>;
  }
  if (!data?.items?.length) {
    return (
      <section className="related-stories">
        <div className="related-stories__heading"><h2>Gợi ý dành cho bạn</h2></div>
        <p className="related-stories__state">Chưa có đủ dữ liệu để tạo gợi ý phù hợp.</p>
      </section>
    );
  }

  return (
    <section className="related-stories">
      <div className="related-stories__heading">
        <div>
          <span>Gợi ý đọc tiếp</span>
          <h2>Gợi ý dựa trên sở thích cho bạn</h2>
        </div>
      </div>
      <div className="related-stories__grid">
        {data.items.map((story) => (
          <article className="related-story-card" key={story.id}>
            <Link to={`/story/${story.id}`}>
              <CoverImage src={story.image} alt={story.storyname} />
            </Link>
            <div>
              <h3><Link to={`/story/${story.id}`}>{story.storyname}</Link></h3>
              <p>{story.author}</p>
              <span>{story.status?.story_status || 'Đang cập nhật'}</span>
              <small>{story.latestChapterName || `${story.chapterCount || 0} chương`}</small>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default RelatedStories;
