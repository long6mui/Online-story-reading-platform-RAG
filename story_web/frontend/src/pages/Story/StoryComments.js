import { useContext, useEffect, useState } from 'react';
import request from '~/utils/request';
import { AuthContext } from '~/utils/AuthContext';
import Pagination from '~/utils/pagination';
import { toast } from '~/utils/toast-message';

function StoryComments({ storyId }) {
  const { isLoggedIn, user, userRole } = useContext(AuthContext);
  const [comments, setComments] = useState([]);
  const [content, setContent] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchComments = async (targetPage = page) => {
    try {
      setLoading(true);
      setError('');
      const response = await request.get(`/stories/${storyId}/comments`, { params: { page: targetPage, limit: 20 } });
      setComments(response.data.items);
      setTotalPages(response.data.pagination.totalPages || 1);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComments(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId, page]);

  const submit = async (event) => {
    event.preventDefault();
    try {
      const response = await request.post(`/stories/${storyId}/comments`, { content });
      setContent('');
      setComments((current) => [response.data, ...current]);
      toast({ title: 'Thành công', message: 'Đã đăng bình luận.', type: 'success', duration: 2000 });
    } catch (requestError) {
      toast({ title: 'Không thể bình luận', message: requestError.response?.data?.message || requestError.message, type: 'error', duration: 2500 });
    }
  };

  const remove = async (commentId) => {
    if (!window.confirm('Xóa bình luận này?')) return;
    await request.delete(`/comments/${commentId}`);
    setComments((current) => current.filter((comment) => comment.id !== commentId));
  };

  return (
    <section className="story-comments">
      <h2>Bình luận</h2>
      {isLoggedIn ? (
        <form onSubmit={submit}>
          <textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={1000} required placeholder="Viết bình luận..." />
          <button type="submit">Đăng bình luận</button>
        </form>
      ) : <p>Đăng nhập để tham gia bình luận.</p>}
      {loading && <p>Đang tải bình luận...</p>}
      {error && <p>{error}</p>}
      {!loading && !error && comments.length === 0 && <p>Chưa có bình luận nào.</p>}
      <div className="comment-list">
        {comments.map((comment) => (
          <article key={comment.id} className="comment-item">
            <strong>{comment.user?.username || 'Người dùng'}</strong>
            <time>{new Date(comment.created_at).toLocaleString()}</time>
            <p>{comment.content}</p>
            {(userRole === 'admin' || user?.id === comment.user_id) && <button type="button" onClick={() => remove(comment.id)}>Xóa</button>}
          </article>
        ))}
      </div>
      {totalPages > 1 && <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />}
    </section>
  );
}

export default StoryComments;
