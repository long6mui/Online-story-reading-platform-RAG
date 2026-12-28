import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import request from '~/utils/request';
import './ChapterPage.scss';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faListUl } from '@fortawesome/free-solid-svg-icons';
import normalizeChapterContent from '~/utils/normalizeChapterContent';
import {
    loadReaderPreferences,
    readerPreferenceStyles,
    saveReaderPreferences,
} from '~/utils/readerPreferences';
import { AuthContext } from '~/utils/AuthContext';
import ReaderSettings from '~/components/ReaderSettings/ReaderSettings';

function ChapterPage() {
    const { user } = useContext(AuthContext);
    const navigate = useNavigate();
    const { storyId, chapterNum } = useParams();
    const [chapter, setChapter] = useState(null);
    const [story, setStory] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [showChapterList, setShowChapterList] = useState(false);
    const [error, setError] = useState('');
    const [readerPreferences, setReaderPreferences] = useState(loadReaderPreferences);

    const currentIndex = useMemo(
        () => chapters.findIndex((item) => Number(item.chapternum) === Number(chapterNum)),
        [chapterNum, chapters],
    );
    const previousChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
    const nextChapter = currentIndex >= 0 && currentIndex < chapters.length - 1 ? chapters[currentIndex + 1] : null;
    const normalizedContent = useMemo(
        () => normalizeChapterContent(chapter?.content, {
            chapterName: chapter?.chaptername,
            chapterNum: chapter?.chapternum,
        }),
        [chapter?.chaptername, chapter?.chapternum, chapter?.content],
    );

    const updateReaderPreferences = useCallback((value) => {
        setReaderPreferences(saveReaderPreferences(value));
    }, []);

    const goToChapter = useCallback((target) => {
        if (target) navigate(`/story/${storyId}/chapter/${target.chapternum}`);
    }, [navigate, storyId]);

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === 'ArrowLeft') goToChapter(previousChapter);
            if (event.key === 'ArrowRight') goToChapter(nextChapter);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [goToChapter, nextChapter, previousChapter]);

    useEffect(() => {
        let active = true;
        setChapter(null);
        setError('');
        Promise.all([
            request.get(`/chapters/story/${storyId}/chapter/${chapterNum}`),
            request.get(`/stories/${storyId}`),
            request.get(`/chapters/story/${storyId}`),
        ]).then(([chapterResponse, storyResponse, chapterListResponse]) => {
            if (!active) return;
            setChapter(chapterResponse.data);
            setStory(storyResponse.data);
            setChapters(chapterListResponse.data);
            const readKey = `story-read:${storyId}:${chapterNum}`;
            if (!sessionStorage.getItem(readKey)) {
                request.post(`/stories/${storyId}/read`)
                    .then(() => sessionStorage.setItem(readKey, '1'))
                    .catch(() => {});
            }
        }).catch(() => {
            if (active) setError('Không thể tải chương này. Chương có thể không tồn tại hoặc đã bị xóa.');
        });
        return () => { active = false; };
    }, [chapterNum, storyId]);

    useEffect(() => {
        if (!user || !chapter?.id) return;
        request.post('/history', { chapterId: chapter.id }).catch(() => {});
    }, [chapter?.id, user]);

    if (error) return <div className="chapter-wrapper"><p>{error}</p><Link to={`/story/${storyId}`}>Quay lại trang truyện</Link></div>;
    if (!chapter || !story) return <div className="chapter-wrapper">Đang tải chương...</div>;

    return (
        <div
            className={`chapter-wrapper chapter-theme--${readerPreferences.background}`}
            style={readerPreferenceStyles(readerPreferences)}
        >
            <ReaderSettings preferences={readerPreferences} onChange={updateReaderPreferences} />
            <Link to={`/story/${storyId}`}><h1>{story.storyname}</h1></Link>
            <button className="chapter-title-refresh" type="button" onClick={() => navigate(0)}>
                Chương {chapter.chapternum}: {chapter.chaptername}
            </button>

            <div className="chapter-nav">
                <div className="chapter-actions">
                    <button className={`chapter-prev ${previousChapter ? '' : 'disabled'}`} type="button" onClick={() => goToChapter(previousChapter)}>
                        Chương trước
                    </button>
                    <button className="chapter-jump" type="button" onClick={() => setShowChapterList((value) => !value)}>
                        <FontAwesomeIcon icon={faListUl} className={`chapter-list-icon ${showChapterList ? 'active' : ''}`} />
                        {showChapterList && (
                            <div className="chapter-list-dropdown">
                                {chapters.map((item) => (
                                    <Link
                                        key={item.id}
                                        to={`/story/${storyId}/chapter/${item.chapternum}`}
                                        className={Number(item.chapternum) === Number(chapterNum) ? 'active' : ''}
                                    >
                                        Chương {item.chapternum}: {item.chaptername}
                                    </Link>
                                ))}
                            </div>
                        )}
                    </button>
                    <button className={`chapter-next ${nextChapter ? '' : 'disabled'}`} type="button" onClick={() => goToChapter(nextChapter)}>
                        Chương sau
                    </button>
                </div>
            </div>

            <div className="chapter-content">
                <div dangerouslySetInnerHTML={{ __html: normalizedContent }} />
            </div>
        </div>
    );
}

export default ChapterPage;
