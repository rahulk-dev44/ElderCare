import axios from 'axios';

// All requests go to /api/... (the Vite proxy sends them to the backend).
const api = axios.create({ baseURL: '/api' });

// Attach the saved token to every request (sessionStorage keeps each browser tab's login independent)
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the token is expired or the user was deactivated, log out and go to /login
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const isLogin = err.config?.url?.includes('/auth/login');
    if (err.response?.status === 401 && !isLogin) {
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Turn any error into a message safe to show on screen
export function errorMessage(err) {
  return err.response?.data?.error?.message || 'Cannot reach the server. Is the backend running?';
}

// The error code from API.md (e.g. 'STOCK_EMPTY'), if there is one
export function errorCode(err) {
  return err.response?.data?.error?.code;
}

export default api;
