import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import request from '~/utils/request';
import './FavoritesPage.scss';
import CoverImage from '~/components/CoverImage';

function FavoritesPage() {
  const [stories, setStories] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    request.get('/users/me/favorites')
      .then((response) => setStories(response.data))
      .catch((requestError) => setError(requestError.response?.data?.message || requestError.message));
  }, []);

  const removeFavorite = async (storyId) => {
    await request.delete(`/stories/${storyId}/favorite`);
    setStories((current) => current.filter((story) => story.id !== storyId));
  };

  return (
    <div className="favorites-page">
      <h2>Truyện yêu thích</h2>
      {error && <p>{error}</p>}
      {!error && !stories.length && <p>Bạn chưa yêu thích truyện nào.</p>}
      <div className="favorites-grid">
        {stories.map((story) => (
          <article key={story.id} className="favorite-card">
            <CoverImage src={story.image} alt={story.storyname} />
            <div>
              <h3><Link to={`/story/${story.id}`}>{story.storyname}</Link></h3>
              <p>Tác giả: {story.author}</p>
              <p>{Number(story.rating || 0).toFixed(1)}/5 · {story.num_likes || 0} lượt yêu thích</p>
              <button type="button" onClick={() => removeFavorite(story.id)}>Bỏ yêu thích</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default FavoritesPage;
