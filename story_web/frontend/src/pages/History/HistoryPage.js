import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import request from '~/utils/request';
import { toast } from '~/utils/toast-message';
import './HistoryPage.scss';

function HistoryPage() {
    const [history, setHistory] = useState([]);
    const [error, setError] = useState(null);

    useEffect(() => {
        request.get('/history')
            .then((res) => {
                const grouped = res.data.reduce((result, item) => {
                    if (!result[item.storyId] || new Date(item.lastRead) > new Date(result[item.storyId].lastRead)) {
                        result[item.storyId] = item;
                    }
                    return result;
                }, {});
                setHistory(Object.values(grouped));
            })
            .catch((err) => setError(err.response?.data?.message || err.message));
    }, []);

    const handleDelete = async (chapterId) => {
        try {
            await request.delete(`/history/${chapterId}`);
            setHistory((items) => items.filter((item) => item.chapterId !== chapterId));
            toast({ title: 'Thành công!', message: 'Đã xóa lịch sử đọc.', type: 'success', duration: 3000 });
        } catch (err) {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        }
    };

    if (error) return <div className="history-page"><h2>Lịch sử đọc</h2><p>{error}</p></div>;
    if (!history.length) return <div className="history-page"><h2>Lịch sử đọc</h2><p>Chưa có lịch sử đọc nào.</p></div>;

    return (
        <div className="history-page">
            <h2>Lịch sử đọc</h2>
            <ul className="history-list">
                {history.map((item) => (
                    <li key={item.chapterId} className="history-item">
                        <span className="history-item-name"><Link to={`/story/${item.storyId}`}>{item.storyName}</Link></span>
                        <span className="history-item-chapter"> - Chương: <Link to={`/story/${item.storyId}/chapter/${item.chapternum}`}>{item.chapternum}</Link></span>
                        <span className="time"> - Lúc: {new Date(item.lastRead).toLocaleString()}</span>
                        <button className="delete-button" onClick={() => handleDelete(item.chapterId)}>Delete</button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default HistoryPage;
