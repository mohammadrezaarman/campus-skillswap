const TOKEN_KEY = 'skillswap_token';

// Each tab keeps its own account through reloads. Retire the shared token
// from older builds so a second tab cannot silently switch the first user.
localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(message, status, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export function getStoredToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

function buildQuery(params) {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.append(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function apiRequest(
  path,
  { method = 'GET', body, query, skipAuthRedirect = false } = {}
) {
  const token = getStoredToken();
  const headers = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`/api${path}${buildQuery(query)}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuthRedirect && token) {
      setStoredToken(null);
      window.dispatchEvent(new CustomEvent('skillswap:unauthorized'));
    }
    throw new ApiError(
      data?.error || `Request failed with status ${response.status}`,
      response.status,
      data
    );
  }

  return data;
}

const EDITABLE_LISTING_FIELDS = [
  'category_id',
  'title',
  'description',
  'level',
  'session_duration_minutes',
  'total_teaching_hours',
  'offered_session_count',
  'teaching_mode',
  'platform',
  'communication_preference',
  'availability_notes',
];

const userCache = new Map();

export function invalidateUserCache(userId) {
  if (userId === undefined) {
    userCache.clear();
  } else {
    userCache.delete(Number(userId));
  }
}

export const api = {
  // Public & system
  health: () => apiRequest('/health'),
  getRules: () => apiRequest('/rules'),
  getInstitutions: () => apiRequest('/institutions'),
  getCategories: () => apiRequest('/categories'),
  createCategory: (body) => apiRequest('/categories', { method: 'POST', body }),

  // Auth & profiles
  login: (body) =>
    apiRequest('/auth/login', { method: 'POST', body, skipAuthRedirect: true }),
  register: (body) =>
    apiRequest('/auth/register', { method: 'POST', body, skipAuthRedirect: true }),
  getMe: () => apiRequest('/auth/me'),
  updateMe: async ({ full_name, bio }) => {
    const res = await apiRequest('/users/me', {
      method: 'PATCH',
      body: { full_name, bio },
    });
    invalidateUserCache(res?.user_id);
    return res;
  },
  getUser: (id) => apiRequest(`/users/${id}`),
  getUserCached: (id) => {
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) return Promise.resolve(null);
    if (!userCache.has(numId)) {
      const promise = apiRequest(`/users/${numId}`).catch(() => null);
      userCache.set(numId, promise);
    }
    return userCache.get(numId);
  },

  // Listings
  getListings: (query) => apiRequest('/listings', { query }),
  getListing: (id) => apiRequest(`/listings/${id}`),
  createListing: (body) => apiRequest('/listings', { method: 'POST', body }),
  updateListing: (id, raw) => {
    const body = {};
    for (const key of EDITABLE_LISTING_FIELDS) {
      if (raw[key] !== undefined) body[key] = raw[key];
    }
    return apiRequest(`/listings/${id}`, { method: 'PATCH', body });
  },
  updateListingStatus: (id, listing_status) =>
    apiRequest(`/listings/${id}/status`, {
      method: 'PATCH',
      body: { listing_status },
    }),

  // Notifications & Requests
  getNotifications: (query) => apiRequest('/notifications', { query }),
  createRequest: (listingId, body = {}) =>
    apiRequest(`/listings/${listingId}/requests`, { method: 'POST', body }),
  getRequests: (query) => apiRequest('/requests', { query }),
  updateRequestStatus: (requestId, request_status) =>
    apiRequest(`/requests/${requestId}`, {
      method: 'PATCH',
      body: { request_status },
    }),

  // Sessions & Reviews
  getSessions: () => apiRequest('/sessions'),
  getSession: (id) => apiRequest(`/sessions/${id}`),
  createSession: (body) => apiRequest('/sessions', { method: 'POST', body }),
  addSessionParticipant: (sessionId, request_id) =>
    apiRequest(`/sessions/${sessionId}/participants`, {
      method: 'POST',
      body: { request_id: Number(request_id) },
    }),
  confirmSession: (sessionId) =>
    apiRequest(`/sessions/${sessionId}/confirm`, { method: 'POST', body: {} }),
  cancelSession: (sessionId, reason) =>
    apiRequest(`/sessions/${sessionId}/cancel`, {
      method: 'POST',
      body: reason ? { reason } : {},
    }),
  createReview: (sessionId, body) =>
    apiRequest(`/sessions/${sessionId}/reviews`, { method: 'POST', body }),

  // Wallet, Referrals & Disputes
  getWallet: (query) => apiRequest('/wallet', { query }),
  getReferrals: () => apiRequest('/referrals'),
  getDisputes: () => apiRequest('/disputes'),
  createDispute: ({ description, transaction_id }) =>
    apiRequest('/disputes', {
      method: 'POST',
      body: {
        description,
        ...(transaction_id ? { transaction_id: Number(transaction_id) } : {}),
      },
    }),

  // Admin moderation & audit
  adminGetUsers: (query) => apiRequest('/admin/users', { query }),
  adminGetAffiliations: (query) => apiRequest('/admin/affiliations', { query }),
  adminVerifyAffiliation: (id, reason) =>
    apiRequest(`/admin/affiliations/${id}/verify`, {
      method: 'POST',
      body: { reason },
    }),
  adminSuspendUser: (id, reason) =>
    apiRequest(`/admin/users/${id}/suspend`, {
      method: 'POST',
      body: { reason },
    }),
  adminUnsuspendUser: (id, reason) =>
    apiRequest(`/admin/users/${id}/unsuspend`, {
      method: 'POST',
      body: { reason },
    }),
  adminRemoveListing: (id, reason) =>
    apiRequest(`/admin/listings/${id}/remove`, {
      method: 'POST',
      body: { reason },
    }),
  adminReviewDispute: (id, reason) =>
    apiRequest(`/admin/disputes/${id}/review`, {
      method: 'POST',
      body: { reason },
    }),
  adminResolveDispute: (id, { dispute_status, reason, adjustment_amount }) =>
    apiRequest(`/admin/disputes/${id}/resolve`, {
      method: 'POST',
      body: {
        dispute_status,
        reason,
        ...(dispute_status === 'resolved' && adjustment_amount
          ? { adjustment_amount: Number(adjustment_amount) }
          : {}),
      },
    }),
  adminGetActions: (query) => apiRequest('/admin/actions', { query }),
  adminGetQueryLogs: (query) => apiRequest('/admin/query-logs', { query }),
};
