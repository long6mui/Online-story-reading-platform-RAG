import { Link } from 'react-router-dom';
import StoryItem from './StoryItem';

function StoryNewList({ stories }) {
  return (
    <section className="section-stories-no-image">
      <div className="section-heading"><span>Truyện mới cập nhật</span><Link to="/category?sort=updated">Xem tất cả</Link></div>
      <div className="section-stories-no-image__list">
        {stories.map((story) => <StoryItem key={story.id} story={story} variant="new" />)}
      </div>
    </section>
  );
}

export default StoryNewList;
