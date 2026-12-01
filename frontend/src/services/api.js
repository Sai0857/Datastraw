import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('datastraw_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('datastraw_token');
      localStorage.removeItem('datastraw_user');
      window.dispatchEvent(new CustomEvent('datastraw:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(error, fallback = 'An unexpected error occurred') {
  return (
    error?.response?.data?.message ||
    error?.response?.data?.error?.details?.[0]?.message ||
    error?.message ||
    fallback
  );
}

export default api;
