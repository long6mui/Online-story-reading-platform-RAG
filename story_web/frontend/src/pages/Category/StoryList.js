import StoryItem from './StoryItem';
import Pagination from '~/utils/pagination';

function StoryList({ stories, currentPage, totalPages, onPageChange }) {
  return (
    <section className="category-results">
      {!stories.length && <div className="empty-state">Chưa có truyện phù hợp. Hãy thử thay đổi bộ lọc.</div>}
      <div className="category-results__grid">{stories.map((story) => <StoryItem key={story.id} story={story} />)}</div>
      <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={onPageChange} />
    </section>
  );
}

export default StoryList;
