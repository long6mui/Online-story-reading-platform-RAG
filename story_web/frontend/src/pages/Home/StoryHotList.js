import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import CoverImage from '~/components/CoverImage';
import heroBackground from '~/assets/images/metruyenchu-hero.jpg';

function StoryHotList({ stories }) {
  const slides = stories.slice(0, 5);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides.length < 2) return undefined;
    const timer = setInterval(() => setActive((value) => (value + 1) % slides.length), 5000);
    return () => clearInterval(timer);
  }, [paused, slides.length]);

  if (!slides.length) return null;
  const story = slides[active];
  const move = (amount) => setActive((active + amount + slides.length) % slides.length);

  return (
    <section
      className="story-carousel"
      style={{ backgroundImage: `linear-gradient(90deg, rgba(255,253,248,.98), rgba(255,253,248,.72)), url(${heroBackground})` }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-roledescription="carousel"
    >
      <div className="grid wide story-carousel__inner">
        <div className="story-carousel__content">
          <span className="eyebrow">Đề cử nổi bật</span>
          <h1>{story.storyname}</h1>
          <p className="story-carousel__author">{story.author}</p>
          <p className="story-carousel__description">{story.content}</p>
          <div className="story-carousel__metrics">
            <span>{Number(story.num_views || 0).toLocaleString('vi-VN')} lượt xem</span>
            <span>{Number(story.rating || 0).toFixed(1)}/5 điểm</span>
            <span>{story.latestChapterNum || story.chapterCount || 0} chương</span>
          </div>
          <Link to={`/story/${story.id}`}>Đọc truyện</Link>
        </div>
        <Link className="story-carousel__cover" to={`/story/${story.id}`}>
          <CoverImage src={story.image} alt={story.storyname} />
        </Link>
        <button className="story-carousel__arrow story-carousel__arrow--prev" type="button" onClick={() => move(-1)} aria-label="Truyện trước">‹</button>
        <button className="story-carousel__arrow story-carousel__arrow--next" type="button" onClick={() => move(1)} aria-label="Truyện sau">›</button>
        <div className="story-carousel__dots">
          {slides.map((slide, index) => (
            <button key={slide.id} className={index === active ? 'is-active' : ''} type="button" onClick={() => setActive(index)} aria-label={`Hiển thị ${slide.storyname}`} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default StoryHotList;
