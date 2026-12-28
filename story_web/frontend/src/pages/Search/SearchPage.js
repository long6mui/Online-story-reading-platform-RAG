import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import request from '~/utils/request';
import StoryItem from '../Category/StoryItem';
import '../Category/CategoryPage.scss';
import './SearchPage.scss';

function SearchPage() {
  const [searchParams] = useSearchParams();
  const keyword = searchParams.get('tukhoa') || '';
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    request.get('/stories', { params: { search: keyword, sort: 'updated', limit: 100 } })
      .then((response) => setItems(response.data.items))
      .catch((err) => setError(err.response?.data?.message || 'Không thể tìm kiếm lúc này.'))
      .finally(() => setLoading(false));
  }, [keyword]);

  return (
    <main className="grid wide search-page">
      <header className="category-page__header"><span>Tìm kiếm</span><h1>Kết quả cho “{keyword}”</h1><p>{items.length} truyện được tìm thấy</p></header>
      {loading && <div className="home-request-state">Đang tìm trong kho truyện...</div>}
      {error && <div className="home-request-state home-request-state--error">{error}</div>}
      {!loading && !error && <section className="category-results"><div className="category-results__grid">{items.map((story) => <StoryItem key={story.id} story={story} />)}</div>{!items.length && <div className="empty-state">Không tìm thấy truyện phù hợp.</div>}</section>}
    </main>
  );
}

export default SearchPage;
