import { useParams } from 'react-router-dom';
import { useState, useEffect, useContext, useMemo, useRef } from 'react';
import request from '~/utils/request';
import './StoryPage.scss';
import ListCateGory from '../Home/ListCategory';
import StoryHeader from './StoryHeader';
import StoryInfo from './StoryInfo';
import StoryRating from './StoryRating';
import StoryContent from './StoryContent';
import ChapterList from './ChapterList';
import StoryComments from './StoryComments';
import CoverImage from '~/components/CoverImage';
import { AuthContext } from '~/utils/AuthContext';
import StoryActions from './StoryActions';
import RelatedStories from './RelatedStories';

function StoryPage() {
    const { id } = useParams();
    const { isLoggedIn } = useContext(AuthContext);
    const [story, setStory] = useState(null);
    const [chapters, setChapters] = useState([]);
    const [isExpanded, setIsExpanded] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [continueItem, setContinueItem] = useState(null);
    const [related, setRelated] = useState(null);
    const [relatedLoading, setRelatedLoading] = useState(true);
    const chapterListRef = useRef(null);
    const firstChapter = useMemo(
        () => chapters.reduce((first, chapter) => (!first || Number(chapter.chapternum) < Number(first.chapternum) ? chapter : first), null),
        [chapters],
    );

    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                const [storyRes, chapterRes] = await Promise.all([
                    request.get(`/stories/${id}`),
                    request.get(`/chapters/story/${id}`)
                ]);
                setStory(storyRes.data);
                setChapters(chapterRes.data);
                const viewKey = `viewedStory_${id}`;
                if (!sessionStorage.getItem(viewKey)) {
                    sessionStorage.setItem(viewKey, '1');
                    request.post(`/stories/${id}/view`).then((viewRes) => {
                        setStory((current) => ({ ...current, num_views: viewRes.data.num_views }));
                    }).catch(() => sessionStorage.removeItem(viewKey));
                }
            } catch (err) {
                console.error("Lỗi khi lấy truyện:", err);
                setError(err.message);
                setStory({ 
                    storyname: 'Lỗi tải truyện',
                    content: 'Không thể tải nội dung truyện',
                    image: '' 
                });
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [id]);

    useEffect(() => {
        let active = true;
        setRelatedLoading(true);
        request.get(`/stories/${id}/related`, { params: { limit: 6 } })
            .then((response) => { if (active) setRelated(response.data); })
            .catch(() => { if (active) setRelated({ uploader: null, items: [] }); })
            .finally(() => { if (active) setRelatedLoading(false); });
        return () => { active = false; };
    }, [id]);

    useEffect(() => {
        let active = true;
        if (!isLoggedIn) {
            setContinueItem(null);
            return undefined;
        }
        request.get(`/history/story/${id}`)
            .then((response) => { if (active) setContinueItem(response.data.item); })
            .catch(() => { if (active) setContinueItem(null); });
        return () => { active = false; };
    }, [id, isLoggedIn]);

    const openContents = () => {
        chapterListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        chapterListRef.current?.focus({ preventScroll: true });
    };

    const totalPages = Math.ceil(chapters.length / 50);

    if (loading) return <div className="loading">Đang tải...</div>;
    if (error) return <div className="error">Đã xảy ra lỗi: {error}</div>;

    return (
        <div className='grid wide'>
            <div className='row' style={{alignItems:'flex-start'}}>
                <div className='col c-12 m-8 l-9'>
                    <StoryHeader />
                    
                    <div className='story-detail'>
                        <div className='story-detail__top'>
                            <div className='row' style={{alignItems: 'flex-start'}}>
                                <div className='col c-12 m-12 l-3 story-detail__top--image'>
                                    <div className='book-3d'>
                                        <CoverImage src={story.image} alt={story.storyname} />
                                    </div>
                                </div>
                                <div className='col c-12 m-12 l-9'>
                                    <div className='story-name'>{story.storyname}</div>
                                    <StoryRating
                                        story={story}
                                        storyId={id}
                                        onStoryUpdated={(engagement) => setStory((current) => ({ ...current, ...engagement }))}
                                    />
                                    <StoryActions
                                        storyId={id}
                                        firstChapter={firstChapter}
                                        continueItem={continueItem}
                                        onOpenContents={openContents}
                                    />
                                    <StoryContent 
                                        content={story.content} 
                                        isExpanded={isExpanded}
                                        setIsExpanded={setIsExpanded}
                                    />
                                </div>
                            </div>
                        </div>
                        
                        <div className='story-detail__bottom'>
                            <div className='row'>
                                <StoryInfo story={story} />
                            </div>
                        </div>

                        <ChapterList 
                            storyName={story.storyname}
                            chapters={chapters}
                            currentPage={currentPage}
                            totalPages={totalPages}
                            onPageChange={(page) => {
                                setCurrentPage(page);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            storyId={id}
                            listRef={chapterListRef}
                        />
                        <RelatedStories data={related} loading={relatedLoading} />
                        <StoryComments storyId={id} />
                    </div>
                </div>
                <div className='col c-12 m-4 l-3 sticky-top'>
                    <ListCateGory />
                </div>
            </div>
            <StoryActions
                compact
                storyId={id}
                firstChapter={firstChapter}
                continueItem={continueItem}
                onOpenContents={openContents}
            />
        </div>
    );
}

export default StoryPage;
