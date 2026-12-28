import React, { useContext, useEffect, useState } from 'react';
import request from '~/utils/request';
import { AuthContext } from '~/utils/AuthContext';
import { toast } from '~/utils/toast-message';
import './SettingsPage.scss';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000';

function SettingsPage() {
    const { setUser } = useContext(AuthContext);
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [avatar, setAvatar] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState('');

    useEffect(() => {
        request.get('/users/me').then((res) => {
            setUsername(res.data.username);
            setEmail(res.data.email);
            setAvatarPreview(res.data.useravatar ? `${BACKEND_URL}${res.data.useravatar}` : '');
        }).catch((err) => {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        });
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const formData = new FormData();
        formData.append('username', username);
        if (avatar) formData.append('avatar', avatar);

        try {
            const res = await request.put('/users/me', formData);
            localStorage.setItem('user', JSON.stringify(res.data.user));
            setUser(res.data.user);
            toast({ title: 'Thành công!', message: 'Đã cập nhật tài khoản.', type: 'success', duration: 3000 });
        } catch (err) {
            toast({ title: 'Thất bại!', message: err.response?.data?.message || err.message, type: 'error', duration: 3000 });
        }
    };

    return (
        <div className="setting-page">
            <h2>Cài đặt tài khoản</h2>
            <form onSubmit={handleSubmit} className="setting-form">
                <div className="form-group"><label htmlFor="username">Tên tài khoản</label><input id="username" value={username} onChange={(e) => setUsername(e.target.value)} required /></div>
                <div className="form-group"><label htmlFor="email">Email</label><input id="email" type="email" value={email} readOnly /></div>
                <div className="form-group">
                    <label htmlFor="avatar">Ảnh đại diện</label>
                    {avatarPreview && <img src={avatarPreview} alt="Avatar Preview" className="avatar-preview" />}
                    <input id="avatar" type="file" accept="image/jpeg,image/png" onChange={(e) => {
                        const file = e.target.files[0];
                        setAvatar(file || null);
                        if (file) setAvatarPreview(URL.createObjectURL(file));
                    }} />
                </div>
                <button type="submit" className="submit-button">Lưu thay đổi</button>
            </form>
        </div>
    );
}

export default SettingsPage;
