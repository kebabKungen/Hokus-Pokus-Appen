import { ZodError, z } from 'zod';
import { createSessionInputSchema, profileUpdateSchema, submitAnswersInputSchema, type SectionCode } from '@hpq/types';
import { authenticate, HttpError, type ServerContext } from './context';
import {
  aiQuestionOverview,
  deleteAiKey,
  generateAiQuestions,
  generateAiQuestionsSchema,
  getAiInstructions,
  getAiKeyStatus,
  listAiModels,
  reportAiQuestion,
  reportAiQuestionSchema,
  saveAiInstructions,
  saveAiInstructionsSchema,
  saveAiKey,
  saveAiKeySchema,
  setAiModel,
  setAiModelSchema,
} from './ai-practice';
import { adminAddSchema, adminAddUser, adminListUsers, adminRemoveAccess, adminResetPassword, adminStatus } from './admin';
import { getAnalysis } from './analysis';
import { buyItem, buyItemSchema, equipItem, equipItemSchema, getShop } from './shop';
import { explainQuestion, reflectInputSchema, reflectOnQuestion } from './explain';
import { listSaved, removeSaved, savedIds, saveQuestion, saveQuestionSchema, updateSavedNote, updateSavedNoteSchema } from './saved';
import { cheerFriend, friendRequestSchema, getFriends, getLeaderboard, removeFriend, respondFriendRequest, sendFriendRequest } from './friends';
import { createChallenge, createChallengeSchema, declineChallenge, listChallenges, startChallenge } from './challenges';
import { abandonSession, createSession, finishSession, getSession, getSessionResult, submitAnswers } from './sessions';
import {
  deleteAccount,
  exportData,
  getDashboard,
  getProfile,
  getProgress,
  getStats,
  listExams,
  listSessions,
  sectionHistory,
  updateProfile,
} from './views';

export interface ApiRequest {
  method: string;
  /** Sökväg efter /api, t.ex. "/sessions/123/finish". */
  path: string;
  authorization: string | null;
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

type Handler = (ctx: ServerContext, userId: string, params: string[], body: unknown) => Promise<unknown>;

const routes: { method: string; pattern: RegExp; handler: Handler }[] = [
  { method: 'GET', pattern: /^\/dashboard$/, handler: (c, u) => getDashboard(c, u) },
  {
    method: 'GET',
    pattern: /^\/project-usage$/,
    handler: async (c) => c.projectUsage ?? { tokens: null, updatedAt: null },
  },
  { method: 'GET', pattern: /^\/stats$/, handler: (c, u) => getStats(c, u) },
  { method: 'GET', pattern: /^\/analysis$/, handler: (c, u) => getAnalysis(c, u) },
  { method: 'GET', pattern: /^\/shop$/, handler: (c, u) => getShop(c, u) },
  { method: 'POST', pattern: /^\/shop\/buy$/, handler: (c, u, _p, b) => buyItem(c, u, buyItemSchema.parse(b).code) },
  {
    method: 'POST',
    pattern: /^\/shop\/equip$/,
    handler: (c, u, _p, b) => {
      const { slot, code } = equipItemSchema.parse(b);
      return equipItem(c, u, slot, code);
    },
  },
  { method: 'GET', pattern: /^\/admin\/me$/, handler: (c, u) => adminStatus(c, u) },
  { method: 'GET', pattern: /^\/admin\/users$/, handler: (c, u) => adminListUsers(c, u) },
  { method: 'POST', pattern: /^\/admin\/users$/, handler: (c, u, _p, b) => adminAddUser(c, u, parseWithMessage(adminAddSchema, b)) },
  { method: 'POST', pattern: /^\/admin\/users\/([^/]+)\/reset-password$/, handler: (c, u, p) => adminResetPassword(c, u, p[0]!) },
  { method: 'DELETE', pattern: /^\/admin\/users\/([^/]+)$/, handler: (c, u, p) => adminRemoveAccess(c, u, p[0]!) },
  { method: 'GET', pattern: /^\/saved$/, handler: (c, u) => listSaved(c, u) },
  { method: 'GET', pattern: /^\/saved\/ids$/, handler: (c, u) => savedIds(c, u) },
  { method: 'POST', pattern: /^\/saved$/, handler: (c, u, _p, b) => saveQuestion(c, u, parseWithMessage(saveQuestionSchema, b)) },
  {
    method: 'PATCH',
    pattern: /^\/saved\/([\w-]+)$/,
    handler: (c, u, p, b) => updateSavedNote(c, u, p[0]!, parseWithMessage(updateSavedNoteSchema, b).note),
  },
  { method: 'DELETE', pattern: /^\/saved\/([\w-]+)$/, handler: (c, u, p) => removeSaved(c, u, p[0]!) },
  { method: 'GET', pattern: /^\/progress$/, handler: (c, u) => getProgress(c, u) },
  { method: 'GET', pattern: /^\/profile$/, handler: (c, u) => getProfile(c, u) },
  { method: 'PATCH', pattern: /^\/profile$/, handler: (c, u, _p, b) => updateProfile(c, u, profileUpdateSchema.parse(b)) },
  { method: 'GET', pattern: /^\/sessions$/, handler: (c, u) => listSessions(c, u) },
  { method: 'POST', pattern: /^\/sessions$/, handler: (c, u, _p, b) => createSession(c, u, createSessionInputSchema.parse(b)) },
  { method: 'GET', pattern: /^\/sessions\/([\w-]+)$/, handler: (c, u, p) => getSession(c, u, p[0]!) },
  { method: 'POST', pattern: /^\/sessions\/([\w-]+)\/finish$/, handler: (c, u, p) => finishSession(c, u, p[0]!) },
  { method: 'POST', pattern: /^\/sessions\/([\w-]+)\/abandon$/, handler: (c, u, p) => abandonSession(c, u, p[0]!) },
  {
    method: 'POST',
    pattern: /^\/sessions\/([\w-]+)\/explain$/,
    handler: (c, u, p, b) => explainQuestion(c, u, p[0]!, explainInputSchema.parse(b).questionId),
  },
  {
    method: 'POST',
    pattern: /^\/sessions\/([\w-]+)\/reflect$/,
    handler: (c, u, p, b) => reflectOnQuestion(c, u, p[0]!, parseWithMessage(reflectInputSchema, b)),
  },
  { method: 'GET', pattern: /^\/sessions\/([\w-]+)\/result$/, handler: (c, u, p) => getSessionResult(c, u, p[0]!) },
  { method: 'POST', pattern: /^\/answers$/, handler: (c, u, _p, b) => submitAnswers(c, u, submitAnswersInputSchema.parse(b).answers) },
  { method: 'GET', pattern: /^\/exams$/, handler: (c, u) => listExams(c, u) },
  { method: 'GET', pattern: /^\/history\/([A-Z]{3})$/, handler: (c, u, p) => sectionHistory(c, u, p[0] as SectionCode) },
  { method: 'GET', pattern: /^\/export$/, handler: (c, u) => exportData(c, u) },
  { method: 'DELETE', pattern: /^\/account$/, handler: (c, u) => deleteAccount(c, u) },
  { method: 'GET', pattern: /^\/ai-key$/, handler: (c, u) => getAiKeyStatus(c, u) },
  {
    method: 'PUT',
    pattern: /^\/ai-key$/,
    handler: (c, u, _p, b) => {
      // Ett tydligt meddelande om nyckelns format i stället för "Ogiltig indata".
      return saveAiKey(c, u, parseWithMessage(saveAiKeySchema, b));
    },
  },
  { method: 'DELETE', pattern: /^\/ai-key$/, handler: (c, u) => deleteAiKey(c, u) },
  { method: 'GET', pattern: /^\/ai-key\/models$/, handler: (c, u) => listAiModels(c, u) },
  { method: 'PUT', pattern: /^\/ai-key\/model$/, handler: (c, u, _p, b) => setAiModel(c, u, parseWithMessage(setAiModelSchema, b)) },
  { method: 'GET', pattern: /^\/ai-instructions$/, handler: async (c, u) => ({ instructions: await getAiInstructions(c, u) }) },
  {
    method: 'PUT',
    pattern: /^\/ai-instructions$/,
    handler: (c, u, _p, b) => saveAiInstructions(c, u, parseWithMessage(saveAiInstructionsSchema, b)),
  },
  { method: 'GET', pattern: /^\/ai-questions$/, handler: (c, u) => aiQuestionOverview(c, u) },
  { method: 'POST', pattern: /^\/ai-questions$/, handler: (c, u, _p, b) => generateAiQuestions(c, u, generateAiQuestionsSchema.parse(b)) },
  {
    method: 'POST',
    pattern: /^\/ai-questions\/([\w-]+)\/report$/,
    handler: (c, u, p, b) => reportAiQuestion(c, u, p[0]!, reportAiQuestionSchema.parse(b ?? {})),
  },
  { method: 'GET', pattern: /^\/friends$/, handler: (c, u) => getFriends(c, u) },
  { method: 'POST', pattern: /^\/friends\/requests$/, handler: (c, u, _p, b) => sendFriendRequest(c, u, parseWithMessage(friendRequestSchema, b)) },
  { method: 'POST', pattern: /^\/friends\/requests\/([\w-]+)\/accept$/, handler: (c, u, p) => respondFriendRequest(c, u, p[0]!, true) },
  { method: 'POST', pattern: /^\/friends\/requests\/([\w-]+)\/decline$/, handler: (c, u, p) => respondFriendRequest(c, u, p[0]!, false) },
  { method: 'DELETE', pattern: /^\/friends\/([\w-]+)$/, handler: (c, u, p) => removeFriend(c, u, p[0]!) },
  { method: 'POST', pattern: /^\/friends\/([\w-]+)\/cheer$/, handler: (c, u, p) => cheerFriend(c, u, p[0]!) },
  { method: 'GET', pattern: /^\/leaderboard\/(week|month)$/, handler: (c, u, p) => getLeaderboard(c, u, p[0] as 'week' | 'month') },
  {
    method: 'GET',
    pattern: /^\/leaderboard\/global\/(week|month)$/,
    handler: (c, u, p) => getLeaderboard(c, u, p[0] as 'week' | 'month', 'global'),
  },
  { method: 'GET', pattern: /^\/challenges$/, handler: (c, u) => listChallenges(c, u) },
  { method: 'POST', pattern: /^\/challenges$/, handler: (c, u, _p, b) => createChallenge(c, u, parseWithMessage(createChallengeSchema, b)) },
  { method: 'POST', pattern: /^\/challenges\/([\w-]+)\/decline$/, handler: (c, u, p) => declineChallenge(c, u, p[0]!) },
  { method: 'POST', pattern: /^\/challenges\/([\w-]+)\/start$/, handler: (c, u, p) => startChallenge(c, u, p[0]!) },
];

const explainInputSchema = z.object({ questionId: z.uuid() });

/** Validerar indata och svarar med schemats första felmeddelande i stället för "Ogiltig indata". */
function parseWithMessage<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? 'Ogiltig indata');
  return r.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleApi(ctx: ServerContext, req: ApiRequest): Promise<ApiResponse> {
  try {
    const path = req.path.replace(/\/+$/, '') || '/';
    if (path === '/health') return { status: 200, body: { ok: true, ai: !!ctx.ai } };
    const matching = routes.filter((r) => r.pattern.test(path));
    if (matching.length === 0) return { status: 404, body: { error: 'Okänd endpoint' } };
    const route = matching.find((r) => r.method === req.method);
    if (!route) return { status: 405, body: { error: 'Metoden stöds inte' } };
    const params = path.match(route.pattern)!.slice(1);
    if (path.startsWith('/sessions/') && !UUID.test(params[0] ?? '')) {
      return { status: 404, body: { error: 'Passet hittades inte' } };
    }
    if (path.startsWith('/ai-questions/') && !UUID.test(params[0] ?? '')) {
      return { status: 404, body: { error: 'Uppgiften hittades inte' } };
    }
    if ((path.startsWith('/friends/') || path.startsWith('/challenges/')) && params[0] !== undefined && !UUID.test(params[0])) {
      return { status: 404, body: { error: 'Hittades inte' } };
    }
    const userId = await authenticate(ctx, req.authorization);
    const body = await route.handler(ctx, userId, params, req.body ?? {});
    return { status: 200, body };
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message, details: err.details } };
    if (err instanceof ZodError) {
      return { status: 400, body: { error: 'Ogiltig indata', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } };
    }
    console.error('[api]', err);
    return { status: 500, body: { error: 'Internt fel' } };
  }
}
