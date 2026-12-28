import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import request from '~/utils/request';
import { AuthContext } from '~/utils/AuthContext';
import { toast } from '~/utils/toast-message';
import '../Settings/SettingsPage.scss';

function ChangePasswordPage() {
  const navigate = useNavigate();
  const { user, setUser } = useContext(AuthContext);
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const submit = async (event) => {
    event.preventDefault();
    if (values.newPassword !== values.confirmPassword) {
      return toast({ title: 'Lỗi', message: 'Mật khẩu xác nhận không khớp.', type: 'error', duration: 2500 });
    }
    try {
      const response = await request.put('/users/me/password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      localStorage.setItem('user', JSON.stringify(response.data.user));
      setUser(response.data.user);
      toast({ title: 'Thành công', message: 'Đã đổi mật khẩu.', type: 'success', duration: 2000 });
      navigate('/');
    } catch (error) {
      toast({ title: 'Không thể đổi mật khẩu', message: error.response?.data?.message || error.message, type: 'error', duration: 2500 });
    }
  };

  return (
    <div className="setting-page">
      <h2>{user?.mustChangePassword ? 'Đổi mật khẩu tạm' : 'Đổi mật khẩu'}</h2>
      <form onSubmit={submit} className="setting-form">
        <div className="form-group"><label>Mật khẩu hiện tại</label><input type="password" value={values.currentPassword} onChange={(event) => setValues({ ...values, currentPassword: event.target.value })} required /></div>
        <div className="form-group"><label>Mật khẩu mới</label><input type="password" minLength={8} maxLength={72} value={values.newPassword} onChange={(event) => setValues({ ...values, newPassword: event.target.value })} required /></div>
        <div className="form-group"><label>Xác nhận mật khẩu mới</label><input type="password" value={values.confirmPassword} onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })} required /></div>
        <button className="submit-button" type="submit">Đổi mật khẩu</button>
      </form>
    </div>
  );
}

export default ChangePasswordPage;
