import { Link } from 'react-router-dom';
import CoverImage from '~/components/CoverImage';

const boards = [
  ['newlyPublished', 'Vừa lên chương', 'chapter'],
  ['weeklyReads', 'Đọc nhiều 7 ngày', 'reads'],
  ['favorites', 'Top yêu thích', 'likes'],
  ['rating', 'Đánh giá cao', 'rating'],
];

const metricText = (story, kind) => {
  if (kind === 'chapter') return story.latestChapterName || `Chương ${story.latestChapterNum || 0}`;
  if (kind === 'rating') return `${Number(story.metricValue || 0).toFixed(1)} / 5`;
  return `${Number(story.metricValue || 0).toLocaleString('vi-VN')} ${story.metricLabel || ''}`;
};

function RankingBoards({ rankings }) {
  return (
    <section className="grid wide ranking-boards">
      {boards.map(([key, title, kind]) => (
        <article className="ranking-board" key={key}>
          <div className="section-heading"><span>{title}</span></div>
          {!rankings[key]?.length && <p className="ranking-board__empty">Chưa có dữ liệu xếp hạng.</p>}
          <ol>
            {(rankings[key] || []).slice(0, 10).map((story, index) => (
              <li className={`ranking-row ranking-row--${index + 1}`} key={story.id}>
                <span className={`ranking-medal ranking-medal--${index + 1}`}>{index + 1}</span>
                {index === 0 && (
                  <Link className="ranking-row__cover" to={`/story/${story.id}`}>
                    <CoverImage src={story.image} alt={story.storyname} />
                  </Link>
                )}
                <div className="ranking-row__content">
                  <Link className="ranking-row__title" to={`/story/${story.id}`}>{story.storyname}</Link>
                  {index === 0 && (
                    <div className="ranking-row__meta">
                      <span>{story.author}</span>
                      <span>{story.types?.[0]?.story_type || 'Chưa phân loại'}</span>
                    </div>
                  )}
                </div>
                <strong>{metricText(story, kind)}</strong>
              </li>
            ))}
          </ol>
        </article>
      ))}
    </section>
  );
}

export default RankingBoards;
