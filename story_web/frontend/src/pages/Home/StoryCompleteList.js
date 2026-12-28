import { Link } from 'react-router-dom';
import StoryItem from './StoryItem';

function StoryCompleteList({ stories }) {
  return (
    <section className="grid wide completed-section">
      <div className="section-heading"><span>Truyện đã hoàn thành</span><Link to="/category?status=Hoàn thành">Xem tất cả</Link></div>
      {!stories.length && <div className="empty-state">Chưa có truyện hoàn thành.</div>}
      <div className="section-stories-image__list">
        {stories.map((story) => <StoryItem key={story.id} story={story} variant="complete" />)}
      </div>
    </section>
  );
}

export default StoryCompleteList;
