import React, { useState, useEffect, useContext, useCallback } from 'react';
import request from '~/utils/request';
import { useNavigate, Link } from 'react-router-dom';
import { AuthContext } from '~/utils/AuthContext';
import { toast } from '~/utils/toast-message';
import './StoryShow.scss';
import CoverImage from '~/components/CoverImage';
import * as categoryService from '~/services/categoryService';

const coverError = (file) => {
    if (!file) return '';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Ảnh bìa chỉ nhận JPEG, PNG hoặc WebP.';
    if (file.size > 5 * 1024 * 1024) return 'Ảnh bìa không được vượt quá 5 MB.';
    return '';
};

function StoryShow() {
    const [stories, setStories] = useState([]);
    const [newStory, setNewStory] = useState({ title: '', author: '', content: '', image: '', types: [], status: 'Đang cập nhật' });
    const [showAddForm, setShowAddForm] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [coverFile, setCoverFile] = useState(null);
    const [uploadingCoverId, setUploadingCoverId] = useState(null);
    const [availableTypes, setAvailableTypes] = useState([]);
    const [coverPreview, setCoverPreview] = useState('');
    const { userRole } = useContext(AuthContext);
    const navigate = useNavigate();

    // Memoize fetchStories
    const fetchStories = useCallback(async (query = '') => {
        try {
            const res = await request.get('/stories/manage', { params: { search: query } });
            setStories(res.data);
        } catch (err) {
            toast({
                title: 'Lỗi!',
                message: `Lỗi tải dữ liệu: ${err.response?.data?.message || err.message}`,
                type: 'error',
                duration: 3000,
            });
            console.error("Lỗi tải dữ liệu:", err);
        }
    }, [setStories]);

    useEffect(() => {
        fetchStories();
        categoryService.getCategories()
            .then((data) => setAvailableTypes((data.items || []).map((item) => item.name)))
            .catch(() => setAvailableTypes([]));
    }, [fetchStories]);

    useEffect(() => {
        if (!coverFile) return setCoverPreview('');
        const preview = URL.createObjectURL(coverFile);
        setCoverPreview(preview);
        return () => URL.revokeObjectURL(preview);
    }, [coverFile]);

    const selectNewCover = (file) => {
        const message = coverError(file);
        if (message) {
            toast({ title: 'Ảnh không hợp lệ', message, type: 'warning', duration: 3000 });
            return setCoverFile(null);
        }
        setCoverFile(file || null);
    };

    const uploadCover = async (storyId, file) => {
        if (!file) return;
        const message = coverError(file);
        if (message) return toast({ title: 'Ảnh không hợp lệ', message, type: 'warning', duration: 3000 });
        const formData = new FormData();
        formData.append('cover', file);
        setUploadingCoverId(storyId);
        try {
            const response = await request.post(`/stories/${storyId}/cover`, formData);
            setStories((current) => current.map((story) => (
                story.id === storyId ? { ...story, image: response.data.story.image } : story
            )));
            toast({ title: 'Thành công!', message: 'Đã cập nhật ảnh bìa.', type: 'success', duration: 2500 });
        } catch (err) {
            toast({ title: 'Không thể tải ảnh', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        } finally {
            setUploadingCoverId(null);
        }
    };

    // Xử lý tìm kiếm
    const handleSearch = (e) => {
        const query = e.target.value;
        setSearchQuery(query);
        fetchStories(query);
    };

    // Xử lý chọn thể loại
    const handleTypeChange = (type) => {
        setNewStory((prev) => {
            const currentTypes = prev.types || [];
            if (currentTypes.includes(type)) {
                return { ...prev, types: currentTypes.filter(t => t !== type) };
            } else {
                return { ...prev, types: [...currentTypes, type] };
            }
        });
    };

    // Xử lý thêm truyện
    const handleAddStory = async (e) => {
        e.preventDefault();
        if (!newStory.types || newStory.types.length === 0) {
            toast({
                title: 'Cảnh báo!',
                message: 'Vui lòng chọn ít nhất một thể loại cho truyện!',
                type: 'warning',
                duration: 3000,
            });
            return;
        }

        try {
            const res = await request.post('/stories', {
                storyname: newStory.title,
                author: newStory.author,
                image: newStory.image,
                content: newStory.content,
                types: newStory.types,
                status: newStory.status,
            });
            if (coverFile) await uploadCover(res.data.id, coverFile);
            toast({
                title: 'Thành công!',
                message: 'Thêm truyện thành công!',
                type: 'success',
                duration: 3000,
            });
            setStories([...stories, res.data]);
            setNewStory({ title: '', author: '', content: '', image: '', types: [], status: 'Đang cập nhật' });
            setCoverFile(null);
            setShowAddForm(false);
            fetchStories();
        } catch (err) {
            toast({
                title: 'Thất bại!',
                message: `Lỗi thêm truyện: ${err.response?.data?.message || err.message}`,
                type: 'error',
                duration: 3000,
            });
            console.error("Lỗi thêm truyện:", err);
        }
    };

    // Xử lý xóa truyện
    const handleDeleteStory = async (id) => {
        if (window.confirm('Bạn có chắc muốn xóa truyện này?')) {
            try {
                await request.delete(`/stories/${id}`);
                toast({
                    title: 'Thành công!',
                    message: 'Xóa truyện thành công!',
                    type: 'success',
                    duration: 3000,
                });
                setStories(stories.filter(story => story.id !== id));
            } catch (err) {
                toast({
                    title: 'Thất bại!',
                    message: `Lỗi xóa truyện: ${err.response?.data?.message || err.message}`,
                    type: 'error',
                    duration: 3000,
                });
                console.error("Lỗi xóa truyện:", err);
            }
        }
    };

    // Chuyển hướng đến trang sửa truyện
    const handleEditStory = (id) => {
        navigate(`/admin/edit-story/${id}`);
    };

    // Chuyển hướng đến trang thêm chương
    const handleAddChapter = (id) => {
        navigate(`/admin/add-chapter/${id}`);
    };

    const handleStatusChange = async (id, status) => {
        try {
            await request.put(`/stories/${id}/status`, { status });
            setStories((current) => current.map((story) => (
                story.id === id ? { ...story, status: { story_status: status } } : story
            )));
        } catch (err) {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        }
    };

    return (
        <div className="story-management">
            <h2>Quản lý Truyện</h2>
            
            {/* Thanh tìm kiếm và nút đăng truyện */}
            <div className="search-add-container">
                <input
                    type="text"
                    value={searchQuery}
                    onChange={handleSearch}
                    placeholder="Tìm theo tên truyện hoặc tác giả..."
                    className="search-input"
                />
                {(userRole === 'admin' || userRole === 'author') && (
                    <>
                        <Link className="add-story-button" to="/admin/import-epub">Nhập EPUB</Link>
                        <button
                            className="add-story-button"
                            onClick={() => setShowAddForm(!showAddForm)}
                        >
                            Đăng truyện mới
                        </button>
                    </>
                )}
            </div>

            {/* Form đăng truyện */}
            {showAddForm && (
                <form onSubmit={handleAddStory} className="add-story-form">
                    <input
                        type="text"
                        value={newStory.title}
                        onChange={(e) => setNewStory({ ...newStory, title: e.target.value })}
                        placeholder="Tên truyện"
                        required
                    />
                    <input
                        type="text"
                        value={newStory.author}
                        onChange={(e) => setNewStory({ ...newStory, author: e.target.value })}
                        placeholder="Tác giả"
                        required
                    />
                    <input
                        type="text"
                        value={newStory.image}
                        onChange={(e) => setNewStory({ ...newStory, image: e.target.value })}
                        placeholder="URL ảnh bìa"
                    />
                    <label className="cover-file-field">
                        Hoặc đính kèm ảnh bìa
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => selectNewCover(e.target.files[0])} />
                    </label>
                    {coverPreview && <CoverImage src={coverPreview} alt="Xem trước ảnh bìa" />}
                    <textarea
                        value={newStory.content}
                        onChange={(e) => setNewStory({ ...newStory, content: e.target.value })}
                        placeholder="Nội dung giới thiệu"
                        required
                    />
                    <select value={newStory.status} onChange={(e) => setNewStory({ ...newStory, status: e.target.value })}>
                        <option>Đang cập nhật</option>
                        <option>Hoàn thành</option>
                        <option>Tạm ngưng</option>
                    </select>
                    <div className="types-selection">
                        <label>Thể loại:</label>
                        <div className="types-list">
                            {availableTypes.map((type) => (
                                <div key={type} className="type-checkbox">
                                    <input
                                        type="checkbox"
                                        checked={newStory.types.includes(type)}
                                        onChange={() => handleTypeChange(type)}
                                    />
                                    {type}
                                </div>
                            ))}
                        </div>
                    </div>
                    <button type="submit">Thêm truyện</button>
                    <button type="button" onClick={() => setShowAddForm(false)}>Hủy</button>
                </form>
            )}

            {/* Bảng danh sách truyện */}
            <table className="story-table">
                <thead>
                    <tr>
                        <th>Tên truyện</th>
                        <th>Ảnh bìa</th>
                        <th>Tác giả</th>
                        <th>Trạng thái</th>
                        <th>Hành động</th>
                    </tr>
                </thead>
                <tbody>
                    {stories.map((story) => (
                        <tr key={story.id}>
                            <td>
                                <Link to={`/story/${story.id}`} className="story-link">
                                    {story.storyname}
                                </Link>
                            </td>
                            <td className="cover-management">
                                <CoverImage src={story.image} alt={story.storyname} />
                                <label>
                                    {uploadingCoverId === story.id ? 'Đang tải...' : story.image ? 'Thay ảnh bìa' : 'Thêm ảnh bìa'}
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        disabled={uploadingCoverId === story.id}
                                        onChange={(e) => uploadCover(story.id, e.target.files[0])}
                                    />
                                </label>
                            </td>
                            <td>{story.author}</td>
                            <td>
                                <select value={story.status?.story_status || 'Đang cập nhật'} onChange={(e) => handleStatusChange(story.id, e.target.value)}>
                                    <option>Đang cập nhật</option>
                                    <option>Hoàn thành</option>
                                    <option>Tạm ngưng</option>
                                </select>
                            </td>
                            <td>
                                <button
                                    className="action-button add-chapter"
                                    onClick={() => handleAddChapter(story.id)}
                                    disabled={userRole !== 'admin' && userRole !== 'author'}
                                >
                                    Thêm chương
                                </button>
                                <button
                                    className="action-button edit"
                                    onClick={() => handleEditStory(story.id)}
                                    disabled={userRole !== 'admin' && userRole !== 'author'}
                                >
                                    Sửa truyện
                                </button>
                                <button
                                    className="action-button delete"
                                    onClick={() => handleDeleteStory(story.id)}
                                    disabled={userRole !== 'admin' && userRole !== 'author'}
                                >
                                    Xóa truyện
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default StoryShow;
