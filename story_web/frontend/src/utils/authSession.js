export const AUTH_EXPIRED_EVENT = 'auth:expired';

export const clearStoredSession = () => {
  localStorage.removeItem('user');
  localStorage.removeItem('userData');
  localStorage.removeItem('token');
};

export const expireSession = (message = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.') => {
  if (!localStorage.getItem('token')) return;
  clearStoredSession();
  window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { message } }));
};
