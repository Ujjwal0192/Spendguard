const BASE = '/api/v1';
let accessToken = null;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function refreshSession() {
  const res = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!res.ok) {
    accessToken = null;
    return null;
  }
  const { data } = await res.json();
  accessToken = data.accessToken;
  return data.user;
}

async function request(path, { method = 'GET', body, retried = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request(path, { method, body, retried: true });
  }
  if (res.status === 204) return null;
  const payload = await res.json();
  if (!res.ok) throw new ApiError(res.status, payload.error?.code, payload.error?.message ?? 'Request failed');
  return payload.data;
}

export async function login(email, password) {
  const data = await request('/auth/login', { method: 'POST', body: { email, password } });
  accessToken = data.accessToken;
  return data.user;
}

export async function logout() {
  await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  accessToken = null;
}

export const listClaims = (cursor) => request(`/claims?limit=15${cursor ? `&cursor=${cursor}` : ''}`);
export const createClaim = (claim) => request('/claims', { method: 'POST', body: claim });
export const submitClaim = (id) => request(`/claims/${id}/submit`, { method: 'PATCH' });
export const approvalQueue = (cursor) => request(`/approvals/queue?limit=50${cursor ? `&cursor=${cursor}` : ''}`);
export const decideClaim = (id, decision, remarks) =>
  request(`/approvals/${id}/decision`, { method: 'PATCH', body: { decision, remarks } });
