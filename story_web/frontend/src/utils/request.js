import axios from 'axios';
import { expireSession } from './authSession';

const request = axios.create({
    baseURL: process.env.REACT_APP_API_URL || 'http://localhost:5000/api',
});

request.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

request.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401 && localStorage.getItem('token')) {
            expireSession();
        }
        if (error.response?.data?.code === 'PASSWORD_CHANGE_REQUIRED') {
            try {
                const user = JSON.parse(localStorage.getItem('user'));
                if (user) localStorage.setItem('user', JSON.stringify({ ...user, mustChangePassword: true }));
            } catch {
                // Ignore invalid local data; login will rebuild it.
            }
            if (window.location.pathname !== '/change-password') window.location.assign('/change-password');
        }
        return Promise.reject(error);
    },
);

export const get = async (path, options = {}) => (await request.get(path, options)).data;
export const post = async (path, data, options = {}) => (await request.post(path, data, options)).data;
export const put = async (path, data, options = {}) => (await request.put(path, data, options)).data;
export const del = async (path, options = {}) => (await request.delete(path, options)).data;

export default request;
