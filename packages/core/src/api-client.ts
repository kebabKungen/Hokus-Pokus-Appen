import type { Api } from './contracts';

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** Kastas när servern inte kan nås – klienten ska då köa svar lokalt. */
export class OfflineError extends Error {
  constructor(cause?: unknown) {
    super('Ingen anslutning till servern');
    this.name = 'OfflineError';
    (this as { cause?: unknown }).cause = cause;
  }
}

export interface ApiClientOptions {
  /** Bas-URL till API:t, t.ex. https://hp.example.com (tom sträng = samma origin). */
  baseUrl: string;
  /** Returnerar användarens access token (Supabase-JWT) eller null. */
  getAccessToken: () => Promise<string | null>;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export function createApiClient(opts: ApiClientOptions): Api {
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const base = opts.baseUrl.replace(/\/$/, '');

  async function request<T>(method: string, path: string, body?: unknown, timeoutMs?: number): Promise<T> {
    const token = await opts.getAccessToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs ?? opts.timeoutMs ?? 20000);
    let res: Response;
    try {
      res = await f(`${base}/api${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        // Inloggning sker med bearer-token – inga cookies behövs (och 'include' bryter CORS).
        credentials: 'omit',
      });
    } catch (err) {
      throw new OfflineError(err);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      const msg = (data as { error?: string } | null)?.error ?? `HTTP ${res.status}`;
      throw new ApiRequestError(msg, res.status, (data as { details?: unknown } | null)?.details);
    }
    return data as T;
  }

  return {
    getDashboard: () => request('GET', '/dashboard'),
    getStats: () => request('GET', '/stats'),
    getAnalysis: () => request('GET', '/analysis'),
    health: () => request('GET', '/health'),
    getProjectUsage: () => request('GET', '/project-usage'),
    getProgress: () => request('GET', '/progress'),
    getProfile: () => request('GET', '/profile'),
    updateProfile: (update) => request('PATCH', '/profile', update),
    createSession: (input) => request('POST', '/sessions', input),
    getSession: (id) => request('GET', `/sessions/${encodeURIComponent(id)}`),
    submitAnswers: (answers) => request('POST', '/answers', { answers }),
    finishSession: (id) => request('POST', `/sessions/${encodeURIComponent(id)}/finish`),
    abandonSession: (id) => request('POST', `/sessions/${encodeURIComponent(id)}/abandon`),
    getSessionResult: (id) => request('GET', `/sessions/${encodeURIComponent(id)}/result`),
    explainQuestion: (sessionId, questionId) =>
      request('POST', `/sessions/${encodeURIComponent(sessionId)}/explain`, { questionId }, 120_000),
    listExams: () => request('GET', '/exams'),
    listSessions: () => request('GET', '/sessions'),
    sectionHistory: (section) => request('GET', `/history/${section}`),
    exportData: () => request('GET', '/export'),
    getAiKey: () => request('GET', '/ai-key'),
    saveAiKey: (input) => request('PUT', '/ai-key', input),
    deleteAiKey: () => request('DELETE', '/ai-key'),
    listAiModels: () => request('GET', '/ai-key/models'),
    setAiModel: (model) => request('PUT', '/ai-key/model', { model }),
    getAiInstructions: () => request('GET', '/ai-instructions'),
    saveAiInstructions: (instructions) => request('PUT', '/ai-instructions', { instructions }),
    reflect: (sessionId, questionId, messages) =>
      request('POST', `/sessions/${encodeURIComponent(sessionId)}/reflect`, { questionId, messages }, 120_000),
    aiQuestions: () => request('GET', '/ai-questions'),
    // Att skapa och kontrollera uppgifter tar tid – vänta upp till fem minuter.
    generateAiQuestions: (input) => request('POST', '/ai-questions', input, 300_000),
    reportAiQuestion: (questionId, reason) =>
      request('POST', `/ai-questions/${encodeURIComponent(questionId)}/report`, reason ? { reason } : {}),
    getFriends: () => request('GET', '/friends'),
    sendFriendRequest: (username) => request('POST', '/friends/requests', { username }),
    respondFriendRequest: (id, accept) => request('POST', `/friends/requests/${encodeURIComponent(id)}/${accept ? 'accept' : 'decline'}`, {}),
    removeFriend: (userId) => request('DELETE', `/friends/${encodeURIComponent(userId)}`),
    cheerFriend: (userId) => request('POST', `/friends/${encodeURIComponent(userId)}/cheer`, {}),
    getLeaderboard: (period, scope = 'friends') => request('GET', scope === 'global' ? `/leaderboard/global/${period}` : `/leaderboard/${period}`),
    listChallenges: () => request('GET', '/challenges'),
    createChallenge: (input) => request('POST', '/challenges', input),
    declineChallenge: (id) => request('POST', `/challenges/${encodeURIComponent(id)}/decline`, {}),
    startChallenge: (id) => request('POST', `/challenges/${encodeURIComponent(id)}/start`, {}),
    getShop: () => request('GET', '/shop'),
    buyItem: (code) => request('POST', '/shop/buy', { code }),
    equipItem: (slot, code) => request('POST', '/shop/equip', { slot, code }),
    getSaved: () => request('GET', '/saved'),
    getSavedIds: () => request('GET', '/saved/ids'),
    // Kan behöva hämta förklaringen ur AI-cachen.
    saveQuestion: (input) => request('POST', '/saved', input, 120_000),
    updateSavedNote: (questionId, note) => request('PATCH', `/saved/${encodeURIComponent(questionId)}`, { note }),
    removeSaved: (questionId) => request('DELETE', `/saved/${encodeURIComponent(questionId)}`),
    adminStatus: () => request('GET', '/admin/me'),
    adminListUsers: () => request('GET', '/admin/users'),
    adminAddUser: (email) => request('POST', '/admin/users', { email }),
    adminResetPassword: (email) => request('POST', `/admin/users/${encodeURIComponent(email)}/reset-password`, {}),
    adminRemoveAccess: (email) => request('DELETE', `/admin/users/${encodeURIComponent(email)}`),
  };
}
