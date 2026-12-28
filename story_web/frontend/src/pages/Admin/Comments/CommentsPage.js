import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import request from '~/utils/request';
import Pagination from '~/utils/pagination';
import { toast } from '~/utils/toast-message';
import '../Data/DataPage.scss';

function CommentsPage() {
  const [comments, setComments] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');

  const load = async () => {
    const response = await request.get('/comments/manage', { params: { page, limit: 20, search } });
    setComments(response.data.items);
    setTotalPages(response.data.pagination.totalPages || 1);
  };

  useEffect(() => { load().catch(() => {}); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (id) => {
    if (!window.confirm('Xóa bình luận này?')) return;
    await request.delete(`/comments/${id}`);
    setComments((current) => current.filter((comment) => comment.id !== id));
    toast({ title: 'Thành công', message: 'Đã xóa bình luận.', type: 'success', duration: 2000 });
  };

  return (
    <div className="data-page">
      <h2>Quản lý bình luận</h2>
      <form onSubmit={(event) => { event.preventDefault(); setPage(1); load(); }}>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm nội dung bình luận..." />
        <button type="submit">Tìm</button>
      </form>
      <table className="user-table">
        <thead><tr><th>Người dùng</th><th>Truyện</th><th>Nội dung</th><th>Thời gian</th><th>Hành động</th></tr></thead>
        <tbody>{comments.map((comment) => (
          <tr key={comment.id}>
            <td>{comment.user?.username}</td>
            <td><Link to={`/story/${comment.story?.id}`}>{comment.story?.storyname}</Link></td>
            <td>{comment.content}</td>
            <td>{new Date(comment.created_at).toLocaleString()}</td>
            <td><button className="delete-button" onClick={() => remove(comment.id)}>Xóa</button></td>
          </tr>
        ))}</tbody>
      </table>
      {totalPages > 1 && <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />}
    </div>
  );
}

export default CommentsPage;
