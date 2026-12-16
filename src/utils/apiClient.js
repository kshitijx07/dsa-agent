import { clearChatSessions } from './chatSession';

const TOKEN_KEY = 'dsa_platform_jwt';
const USER_KEY = 'dsa_platform_user';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession({ token, user }) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
  // The chat kept in this browser belongs to the account that signed out (the server keeps the history).
  clearChatSessions();
}

export function buildAuthHeaders(extra = {}) {
  const token = getStoredToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function authFetch(url, options = {}) {
  const token = getStoredToken();
  const headers = buildAuthHeaders(options.headers || {});
  const res = await fetch(url, {
    ...options,
    headers,
  });
  if (
    res.status === 401 &&
    token &&
    !String(url).includes('/auth/login') &&
    !String(url).includes('/auth/register')
  ) {
    clearAuthSession();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    }
  }
  return res;
}

export async function apiJson(url, options = {}) {
  const res = await authFetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function loginRequest({ email, password }) {
  const data = await apiJson('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  saveAuthSession(data);
  return data;
}

export async function registerRequest({ name, email, password }) {
  const data = await apiJson('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  saveAuthSession(data);
  return data;
}

export async function logoutRequest() {
  try {
    await authFetch('/api/v1/auth/logout', { method: 'POST' });
  } catch {
    // ignore network error on logout
  }
  clearAuthSession();
}

export async function listConversationsRequest(limit = 20) {
  return apiJson(`/api/v1/conversations?limit=${limit}`);
}

export async function createConversationRequest({ threadId, title = 'New chat', mode = 'standard', preferredLanguage = 'python' } = {}) {
  return apiJson('/api/v1/conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ threadId, title, mode, preferredLanguage }),
  });
}

export async function getConversationRequest(threadId) {
  return apiJson(`/api/v1/conversations/${encodeURIComponent(threadId)}`);
}

export async function updateConversationRequest(threadId, payload) {
  return apiJson(`/api/v1/conversations/${encodeURIComponent(threadId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deleteConversationRequest(threadId) {
  return apiJson(`/api/v1/conversations/${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
  });
}

export async function fetchCodeforcesProblemsRequest({ tag = '', q = '', minRating = '', maxRating = '', limit = 16 } = {}) {
  const params = new URLSearchParams();
  if (tag) params.set('tag', tag);
  if (q) params.set('q', q);
  if (minRating !== '') params.set('minRating', String(minRating));
  if (maxRating !== '') params.set('maxRating', String(maxRating));
  params.set('limit', String(limit));
  return apiJson(`/api/v1/platforms/codeforces/problems?${params.toString()}`);
}

export async function fetchCodeforcesContestsRequest(limit = 6) {
  return apiJson(`/api/v1/platforms/codeforces/contests?limit=${limit}`);
}

export async function importPlatformProblemRequest(payload) {
  return apiJson('/api/v1/platforms/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function listNotesRequest() {
  return apiJson('/api/v1/notes');
}

export async function uploadNoteRequest(payload) {
  return apiJson('/api/v1/notes/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deleteNoteRequest(documentId) {
  return apiJson(`/api/v1/notes/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  });
}

export async function getLearnerMemoryRequest() {
  return apiJson('/api/v1/learner/memory');
}

export async function submitLearnerReviewRequest({ topic, quality = 4 }) {
  return apiJson('/api/v1/learner/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, quality }),
  });
}

export async function syncGitHubRepoRequest({ repoUrl, branch = '', limit = 8 }) {
  return apiJson('/api/v1/notes/github-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repoUrl, branch, limit }),
  });
}

export async function generateMicroQuizRequest(topic = '') {
  return apiJson('/api/v1/knowledge/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic }),
  });
}

export async function saveSubmissionMemoryRequest(payload) {
  return apiJson('/api/v1/submissions/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/** Lesson write-back: saves what an attempt taught you into your private library. */
export async function saveLessonRequest(payload) {
  return apiJson('/api/v1/lessons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchProblemTemplatesRequest({ problemKey, language = 'python', query = '' }) {
  const params = new URLSearchParams({ language, q: query });
  return apiJson(`/api/v1/problems/${encodeURIComponent(problemKey || 'custom')}/templates?${params.toString()}`);
}

export async function sliceEditorialRequest({ problemKey, code, language, editorialText }) {
  return apiJson(`/api/v1/problems/${encodeURIComponent(problemKey || 'custom')}/editorial-slice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language, editorialText }),
  });
}

export async function getRevisionPackRequest() {
  return apiJson('/api/v1/revision-pack');
}
