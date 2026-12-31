import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
  timeout: 20000,
});

let refreshing;
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401 && error.config.url === '/auth/me' && !error.config.retried) {
      refreshing ??= api.post('/auth/refresh').finally(() => { refreshing = null; });
      await refreshing;
      return api({ ...error.config, retried: true });
    }
    if (error.response?.status === 401) {
      localStorage.removeItem('tripzovaToken');
      localStorage.removeItem('tripzovaUser');
    }
    return Promise.reject(error);
  },
);

export default api;
