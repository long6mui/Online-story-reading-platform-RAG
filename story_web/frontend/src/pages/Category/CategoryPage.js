import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import request from '~/utils/request';
import * as categoryService from '~/services/categoryService';
import StoryList from './StoryList';
import './CategoryPage.scss';

const sortLabels = { updated: 'Mới cập nhật', new: 'Mới cập nhật', hot: 'Truyện Hot', rating: 'Đánh giá cao' };
const chapterLabels = {
  'under-100': 'Dưới 100 chương',
  '100-499': '100 - 499 chương',
  '500-999': '500 - 999 chương',
  '1000-plus': 'Từ 1000 chương',
};

function CategoryPage() {
  const navigate = useNavigate();
  const { category } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [stories, setStories] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    categoryService.getCategories().then((data) => setCategories(data.items || [])).catch(() => setCategories([]));
  }, []);

  const filters = useMemo(() => ({
    sort: searchParams.get('sort') || 'updated',
    status: searchParams.get('status') || '',
    chapterRange: searchParams.get('chapterRange') || '',
    page: Number(searchParams.get('page')) || 1,
  }), [searchParams]);

  useEffect(() => {
    setLoading(true);
    setError('');
    request.get('/stories', {
      params: { category, ...filters, status: filters.status || undefined, chapterRange: filters.chapterRange || undefined, limit: 20 },
    }).then((response) => {
      setStories(response.data.items);
      setPagination(response.data.pagination);
    }).catch((err) => setError(err.response?.data?.message || 'Không thể tải danh sách truyện.'))
      .finally(() => setLoading(false));
  }, [category, filters]);

  const updateFilter = (name, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(name, value); else next.delete(name);
    if (name !== 'page') next.delete('page');
    setSearchParams(next);
  };

  const categoryName = categories.find((item) => item.slug === category)?.name;
  const titleParts = [categoryName || 'Tất cả truyện', filters.status, chapterLabels[filters.chapterRange], sortLabels[filters.sort]].filter(Boolean);

  return (
    <main className="grid wide category-page">
      <header className="category-page__header">
        <span>Kho truyện</span>
        <h1>{titleParts.join(' · ')}</h1>
        <p>{pagination.total || 0} truyện phù hợp với bộ lọc hiện tại</p>
      </header>
      <section className="story-filters" aria-label="Bộ lọc truyện">
        <label>Thể loại<select value={category || ''} onChange={(event) => { const slug = event.target.value; navigate(slug ? `/category/${slug}?${searchParams}` : `/category?${searchParams}`); }}>
          <option value="">Tất cả thể loại</option>{categories.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.storyCount})</option>)}
        </select></label>
        <label>Trạng thái<select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
          <option value="">Tất cả trạng thái</option><option>Đang cập nhật</option><option>Hoàn thành</option><option>Tạm ngưng</option>
        </select></label>
        <label>Số chương<select value={filters.chapterRange} onChange={(event) => updateFilter('chapterRange', event.target.value)}>
          <option value="">Mọi độ dài</option>{Object.entries(chapterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Sắp xếp<select value={filters.sort} onChange={(event) => updateFilter('sort', event.target.value)}>
          <option value="updated">Mới cập nhật</option><option value="hot">Truyện Hot</option><option value="rating">Đánh giá cao</option>
        </select></label>
        <button type="button" onClick={() => setSearchParams({ sort: 'updated' })}>Xóa bộ lọc</button>
      </section>
      {loading && <div className="home-request-state">Đang tải danh sách truyện...</div>}
      {error && <div className="home-request-state home-request-state--error">{error}</div>}
      {!loading && !error && (
        <StoryList
          stories={stories}
          currentPage={filters.page}
          totalPages={pagination.totalPages}
          onPageChange={(page) => updateFilter('page', String(page))}
        />
      )}
    </main>
  );
}

export default CategoryPage;
