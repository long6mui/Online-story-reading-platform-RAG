import { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import request from '~/utils/request';
import { AuthContext } from '~/utils/AuthContext';
import { toast } from '~/utils/toast-message';

export default function StoryRating({ story, storyId, onStoryUpdated }) {
  const navigate = useNavigate();
  const { isLoggedIn } = useContext(AuthContext);
  const [userRating, setUserRating] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return;
    Promise.all([
      request.get(`/stories/${storyId}/engagement`),
      request.get(`/stories/${storyId}/rating`),
    ]).then(([engagementRes, ratingRes]) => {
      setIsFavorite(engagementRes.data.isFavorite);
      setUserRating(ratingRes.data.userRating);
    }).catch(() => {});
  }, [isLoggedIn, storyId]);

  const requireLogin = () => {
    if (isLoggedIn) return true;
    toast({ title: 'Cần đăng nhập', message: 'Đăng nhập để yêu thích hoặc đánh giá truyện.', type: 'warning', duration: 2500 });
    navigate('/login');
    return false;
  };

  const updateStory = (data) => onStoryUpdated({
    rating: data.rating,
    num_rates: data.num_rates,
    num_likes: data.num_likes,
  });

  const handleRating = async (value) => {
    if (!requireLogin() || busy) return;
    try {
      setBusy(true);
      const response = await request.put(`/stories/${storyId}/rating`, { rating: value });
      setUserRating(value);
      updateStory(response.data);
      toast({ title: 'Đã đánh giá', message: `Bạn đã chấm ${value}/5 sao.`, type: 'success', duration: 2000 });
    } catch (error) {
      toast({ title: 'Không thể đánh giá', message: error.response?.data?.message || error.message, type: 'error', duration: 2500 });
    } finally {
      setBusy(false);
    }
  };

  const handleFavorite = async () => {
    if (!requireLogin() || busy) return;
    try {
      setBusy(true);
      const response = isFavorite
        ? await request.delete(`/stories/${storyId}/favorite`)
        : await request.post(`/stories/${storyId}/favorite`);
      setIsFavorite(response.data.isFavorite);
      updateStory(response.data);
    } catch (error) {
      toast({ title: 'Không thể cập nhật yêu thích', message: error.response?.data?.message || error.message, type: 'error', duration: 2500 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='rate-story'>
      <div className='rate-story__holder' aria-label="Đánh giá truyện">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            className={`rating-star ${value <= (userRating || Math.round(story.rating || 0)) ? 'active' : ''}`}
            onClick={() => handleRating(value)}
            disabled={busy}
            title={`Chấm ${value} sao`}
          >
            ★
          </button>
        ))}
        <button type="button" className={`favorite-button ${isFavorite ? 'active' : ''}`} onClick={handleFavorite} disabled={busy}>
          {isFavorite ? '♥ Đã yêu thích' : '♡ Yêu thích'}
        </button>
      </div>
      <div className='rate-story__value'>
        <strong>{Number(story.rating || 0).toFixed(1)}/5</strong> từ {story.num_rates || 0} lượt đánh giá
        {' · '}{story.num_likes || 0} lượt yêu thích
      </div>
    </div>
  );
}
