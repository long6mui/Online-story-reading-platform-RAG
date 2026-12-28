import { useCallback, useEffect, useState } from 'react';
import * as storyService from '~/services/storyService';
import StoryHotList from './StoryHotList';
import StoryNewList from './StoryNewList';
import ListCateGory from './ListCategory';
import StoryCompleteList from './StoryCompleteList';
import RankingBoards from './RankingBoards';
import './HomePage.scss';

function HomePage() {
  const [lists, setLists] = useState({ hot: [], updated: [], rated: [], completed: [] });
  const [rankings, setRankings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [hot, updated, rated, completed, rankingData] = await Promise.all([
        storyService.getAllStories({ sort: 'hot', limit: 10 }),
        storyService.getAllStories({ sort: 'updated', limit: 18 }),
        storyService.getAllStories({ sort: 'rating', limit: 10 }),
        storyService.getAllStories({ status: 'Hoàn thành', sort: 'updated', limit: 10 }),
        storyService.getRankings(10),
      ]);
      setLists({ hot: hot.items, updated: updated.items, rated: rated.items, completed: completed.items });
      setRankings(rankingData);
    } catch {
      setError('Không thể kết nối backend/database. Hãy bật MySQL trong XAMPP và chạy lại backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStories(); }, [fetchStories]);

  if (loading) return <div className="home-request-state">Đang tải kho truyện...</div>;
  if (error) return <div className="home-request-state home-request-state--error"><p>{error}</p><button type="button" onClick={fetchStories}>Thử lại</button></div>;

  return (
    <main>
      <StoryHotList stories={lists.hot} />
      <div className="grid wide home-layout">
        <div className="home-layout__main"><StoryNewList stories={lists.updated} /></div>
        <aside className="home-layout__aside">
          <ListCateGory />
        </aside>
      </div>
      <RankingBoards rankings={rankings} />
      <StoryCompleteList stories={lists.completed} />
    </main>
  );
}

export default HomePage;
