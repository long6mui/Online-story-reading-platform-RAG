import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import request from '~/utils/request';
import { AuthContext } from '~/utils/AuthContext';
import { toast } from '~/utils/toast-message';
import './DataPage.scss';

function DataPage() {
    const navigate = useNavigate();
    const { user } = useContext(AuthContext);
    const [stats, setStats] = useState({ storyCount: 0, chapterCount: 0, topFavorites: [], topRated: [] });
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [aiStatus, setAiStatus] = useState(null);

    useEffect(() => {
        const fetchData = async () => {
            try {
                // if (!user || user.role !== 'admin') {
                //     toast({
                //         title: 'Quyền truy cập bị từ chối!',
                //         message: 'Chỉ admin mới có thể truy cập trang này.',
                //         type: 'warning',
                //         duration: 3000,
                //     });
                //     navigate('/');
                //     return;
                // }

                const [statsRes, usersRes, aiRes] = await Promise.all([
                    request.get('/users/stats'),
                    request.get('/users'),
                    request.get('/ai/admin/index/status'),
                ]);

                setStats(statsRes.data);
                setUsers(usersRes.data);
                setAiStatus(aiRes.data);
            } catch (err) {
                setError(`Lỗi khi tải dữ liệu: ${err.response?.data?.message || err.message}`);
                toast({
                    title: 'Thất bại!',
                    message: `Lỗi tải dữ liệu: ${err.response?.data?.message || err.message}`,
                    type: 'error',
                    duration: 3000,
                });
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [user, navigate]);

    const handleUpdateRole = async (userId, newRole) => {
        try {
            const res = await request.put(
                `/users/${userId}/role`,
                { role: newRole }
            );
            setUsers(users.map(u => (u.id === userId ? res.data : u)));
            toast({
                title: 'Thành công!',
                message: `Cập nhật quyền thành công cho người dùng ${res.data.username}!`,
                type: 'success',
                duration: 3000,
            });
        } catch (err) {
            toast({
                title: 'Thất bại!',
                message: `Lỗi khi cập nhật quyền: ${err.response?.data?.message || err.message}`,
                type: 'error',
                duration: 3000,
            });
        }
    };

    const handleDeleteUser = async (userId) => {
        try {
            await request.delete(`/users/${userId}`);
            setUsers(users.filter(u => u.id !== userId));
            toast({
                title: 'Thành công!',
                message: 'Xóa người dùng thành công!',
                type: 'success',
                duration: 3000,
            });
        } catch (err) {
            toast({
                title: 'Thất bại!',
                message: `Lỗi khi xóa người dùng: ${err.response?.data?.message || err.message}`,
                type: 'error',
                duration: 3000,
            });
        }
    };

    const handleResetPassword = async (userId) => {
        if (!window.confirm('Tạo mật khẩu tạm cho người dùng này?')) return;
        try {
            const res = await request.post(`/users/${userId}/reset-password`);
            window.alert(`Mật khẩu tạm chỉ hiển thị một lần:\n${res.data.temporaryPassword}`);
        } catch (err) {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        }
    };

    const handleReindex = async () => {
        if (!window.confirm('Đưa toàn bộ kho truyện vào hàng đợi reindex?')) return;
        try {
            const response = await request.post('/ai/admin/index/rebuild');
            const added = response.data.queued.stories + response.data.queued.chapters;
            setAiStatus((current) => ({ ...current, jobs: { ...current.jobs, pending: current.jobs.pending + added } }));
            toast({ title: 'Đã tạo job!', message: 'Chạy npm run ai:worker để xử lý hàng đợi.', type: 'success', duration: 3000 });
        } catch (err) {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        }
    };

    if (loading) return <div>Đang tải dữ liệu...</div>;
    if (error) return <div>{error}</div>;

    return (
        <div className="data-page">
            <h2>Thống kê dữ liệu</h2>
            <div className="stats">
                {[
                    ['Truyện', stats.storyCount],
                    ['Chapter', stats.chapterCount],
                    ['Người dùng', stats.userCount],
                    ['Author', stats.authorCount],
                    ['Lượt đọc đã lưu', stats.readingCount],
                    ['Lượt yêu thích', stats.favoriteCount],
                    ['Lượt đánh giá', stats.ratingCount],
                    ['Bình luận', stats.commentCount],
                ].map(([label, value]) => (
                    <div className="stat-item" key={label}><h3>{label}</h3><p>{value || 0}</p></div>
                ))}
            </div>
            <div className="ranking-lists">
                <section>
                    <h3>Được yêu thích nhất</h3>
                    <ol>{stats.topFavorites.map(story => <li key={story.id}>{story.storyname}: {story.num_likes} lượt</li>)}</ol>
                </section>
                <section>
                    <h3>Đánh giá cao nhất</h3>
                    <ol>{stats.topRated.map(story => <li key={story.id}>{story.storyname}: {Number(story.rating || 0).toFixed(1)}/5</li>)}</ol>
                </section>
            </div>
            {aiStatus && (
                <section className="ai-index-status">
                    <h3>Trạng thái trợ lý truyện</h3>
                    <p>
                        Dịch vụ trả lời: {aiStatus.ollama?.connected ? 'Sẵn sàng' : 'Chưa sẵn sàng'}
                        {' | '}Dữ liệu đã lập chỉ mục: {aiStatus.pointsCount}
                    </p>
                    <p>Pending: {aiStatus.jobs.pending} | Processing: {aiStatus.jobs.processing} | Failed: {aiStatus.jobs.failed}</p>
                    <button onClick={handleReindex}>Lập chỉ mục lại toàn bộ</button>
                    <details>
                        <summary>Chẩn đoán kỹ thuật</summary>
                        <p>Ollama: {aiStatus.ollama?.connected ? 'Đã kết nối' : 'Chưa kết nối'} | Qdrant points: {aiStatus.pointsCount}</p>
                        <p>
                            Trung bình {aiStatus.performance?.sampleSize || 0} phản hồi gần nhất:
                            {' '}retrieval {aiStatus.performance?.averageRetrievalMs ?? '-'} ms,
                            {' '}token đầu {aiStatus.performance?.averageFirstTokenMs ?? '-'} ms,
                            {' '}hoàn tất {aiStatus.performance?.averageLatencyMs ?? '-'} ms
                        </p>
                        {aiStatus.ollama?.error && <p className="ai-index-status__error">Ollama: {aiStatus.ollama.error}</p>}
                        {aiStatus.qdrantError && <p className="ai-index-status__error">Qdrant: {aiStatus.qdrantError}</p>}
                    </details>
                </section>
            )}
            <h3>Danh sách người dùng</h3>
            <table className="user-table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Tên tài khoản</th>
                        <th>Email</th>
                        <th>Quyền</th>
                        <th>Hành động</th>
                    </tr>
                </thead>
                <tbody>
                    {users.map(user => (
                        <tr key={user.id}>
                            <td>{user.id}</td>
                            <td>{user.username}</td>
                            <td>{user.email}</td>
                            <td>
                                <select
                                    value={user.role}
                                    onChange={(e) => handleUpdateRole(user.id, e.target.value)}
                                    disabled={user.role === 'admin'} // Không cho phép thay đổi quyền admin
                                >
                                    <option value="user">User</option>
                                    <option value="author">Author</option>
                                    {user.role === 'admin' && <option value="admin">Admin</option>}
                                </select>
                            </td>
                            <td>
                                <button
                                    className="delete-button"
                                    onClick={() => handleDeleteUser(user.id)}
                                    disabled={user.role === 'admin'} // Không cho phép xóa admin
                                >
                                    Xóa
                                </button>
                                <button
                                    className="reset-button"
                                    onClick={() => handleResetPassword(user.id)}
                                    disabled={user.role === 'admin'}
                                >
                                    Reset mật khẩu
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default DataPage;
