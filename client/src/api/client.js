export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details || {};
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check that the API is running.', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/subscriptions')) {
      window.dispatchEvent(new Event('renewly:unauthorized'));
    }
    throw new ApiError(data.message || 'Request failed', res.status, data.details);
  }
  return data;
}

export const api = {
  me: () => request('/auth/me'),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST', body: {} }),
  list: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return request(`/subscriptions${qs ? `?${qs}` : ''}`);
  },
  summary: () => request('/subscriptions/summary'),
  create: (data) => request('/subscriptions', { method: 'POST', body: data }),
  update: (id, data) => request(`/subscriptions/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => request(`/subscriptions/${id}`, { method: 'DELETE' }),
  renew: (id) => request(`/subscriptions/${id}/renew`, { method: 'POST' }),
};
