import {
  AIError,
  ExplanationService,
  explainAnswerV2,
  REFLECTION_MAX_TURNS,
  ReflectionService,
  reflectOnMistakeV1,
  type ChatTurn,
  type Explanation,
  type ExplanationCache,
} from "@hpq/ai";
import type { DataTable, Question, SectionCode } from "@hpq/types";
import { z } from "zod";
import { HttpError, type ServerContext } from "./context";
import { aiErrorToHttp, resolveAi } from "./ai-practice";
import { loadAnswerKeys, loadMediaImages, loadQuestions } from "./content";

export interface ExplainResult {
  questionId: string;
  explanation: Explanation;
  cached: boolean;
}

export interface ReflectResult {
  questionId: string;
  reply: string;
}

export const reflectInputSchema = z.object({
  questionId: z.uuid(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1500),
      }),
    )
    .max(
      REFLECTION_MAX_TURNS,
      "Samtalet är för långt – börja om för att fortsätta",
    )
    .default([]),
});

/** Cache i tabellen ai_evaluations (bara servern når den). */
export function dbExplanationCache(
  ctx: ServerContext,
  questionId: string,
  userId: string,
  own = false,
): ExplanationCache {
  return {
    async get(key) {
      const { data } = await ctx.db
        .from("ai_evaluations")
        .select("output")
        .eq("cache_key", key)
        .eq("status", "ok")
        .maybeSingle();
      return (data?.output as Explanation | undefined) ?? null;
    },
    async set(key, value, meta) {
      await ctx.db.from("ai_evaluations").upsert(
        {
          cache_key: key,
          question_id: questionId,
          user_id: userId,
          kind: "explanation",
          prompt_version: `${explainAnswerV2.id}:v${explainAnswerV2.version}`,
          model: meta.model,
          output: value as never,
          // Med användarens egen nyckel betalar användaren – räknas inte mot serverns budget.
          cost_usd: own ? 0 : meta.costUsd,
          status: "ok",
        },
        { onConflict: "cache_key", ignoreDuplicates: true },
      );
    },
  };
}

function tableText(t: DataTable): string {
  const rows = t.rows.map((r) =>
    r.map((c) => (c === null ? "" : String(c))).join(" | "),
  );
  return [t.caption, t.columns.join(" | "), ...rows, t.note]
    .filter(Boolean)
    .join("\n");
}

interface AnsweredQuestion {
  question: Question;
  passageText: string | null;
  media: NonNullable<Question["media"]>;
  correctLabel: string;
  selectedLabel: string | null;
}

/**
 * Hämtar frågan i passet med facit och användarens senaste svar. Facit avslöjas
 * bara när användaren redan svarat på frågan, och i fullprov först efter inlämning.
 */
async function loadAnsweredQuestion(
  ctx: ServerContext,
  userId: string,
  sessionId: string,
  questionId: string,
): Promise<AnsweredQuestion> {
  const { data: session } = await ctx.db
    .from("practice_sessions")
    .select("id, mode, state, items")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!session) throw new HttpError(404, "Passet hittades inte");
  const items = (session.items as { questionId: string }[]) ?? [];
  if (!items.some((i) => i.questionId === questionId))
    throw new HttpError(404, "Frågan ingår inte i passet");

  const { data: answer } = await ctx.db
    .from("practice_answers")
    .select("selected_option_id, question_version")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .order("answered_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const finished = session.state === "completed";
  if (session.mode === "full_exam" ? !finished : !answer && !finished) {
    throw new HttpError(
      409,
      "Svara på frågan (eller lämna in provet) innan du ber AI:n om hjälp",
    );
  }

  const { questions, passages } = await loadQuestions(ctx, [questionId], {
    sign: false,
  });
  const q = questions[0];
  if (!q) throw new HttpError(404, "Frågan hittades inte");
  const passage = q.passageId
    ? passages.find((p) => p.id === q.passageId)
    : undefined;
  const media = [...(q.media ?? []), ...(passage?.media ?? [])];

  const keys = await loadAnswerKeys(ctx, [{ questionId, version: q.version }]);
  const correct = q.options.find(
    (o) => o.id === keys.get(`${questionId}:${q.version}`),
  );
  if (!correct) throw new HttpError(500, "Facit saknas för frågan");
  const selected = answer?.selected_option_id
    ? q.options.find((o) => o.id === answer.selected_option_id)
    : undefined;

  const tables = media
    .filter((m) => m.kind === "table" && m.table)
    .map((m) => tableText(m.table!))
    .join("\n\n");
  const passageText =
    [passage?.title, passage?.body, tables].filter(Boolean).join("\n\n") ||
    null;
  return {
    question: q,
    passageText,
    media,
    correctLabel: correct.label,
    selectedLabel: selected?.label ?? null,
  };
}

/** Sant om serverns AI-budget för månaden inte är förbrukad. */
async function withinServerBudget(ctx: ServerContext): Promise<boolean> {
  if (ctx.aiMonthlyBudgetUsd === undefined) return true;
  const now = ctx.now();
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  ).toISOString();
  const { data: spent } = await ctx.db
    .from("ai_evaluations")
    .select("cost_usd")
    .gte("created_at", monthStart);
  const total = (spent ?? []).reduce((sum, r) => sum + Number(r.cost_usd), 0);
  return total < ctx.aiMonthlyBudgetUsd;
}

const NO_AI =
  "AI-hjälp är inte aktiverad. Lägg in en egen AI-nyckel under Inställningar.";

/** Förklarar en fråga i ett pass, efter att användaren svarat. */
export async function explainQuestion(
  ctx: ServerContext,
  userId: string,
  sessionId: string,
  questionId: string,
): Promise<ExplainResult> {
  const a = await loadAnsweredQuestion(ctx, userId, sessionId, questionId);
  const q = a.question;

  // AI-uppgifter har redan en förklaring från när de skapades – ingen ny AI-körning behövs.
  if (q.provenance === "AI_GENERATED") {
    const { data: key } = await ctx.db
      .from("answer_keys")
      .select("notes")
      .eq("question_id", questionId)
      .eq("question_version", q.version)
      .maybeSingle();
    return {
      questionId,
      cached: true,
      explanation: {
        correctOptionLabel: a.correctLabel as Explanation["correctOptionLabel"],
        summary: key?.notes ?? "AI:n gav ingen förklaring.",
        steps: [],
        whyOthersAreWrong: [],
        tip: null,
      },
    };
  }

  const ai = await resolveAi(ctx, userId);
  if (!ai) throw new HttpError(503, NO_AI);
  const cache = dbExplanationCache(ctx, questionId, userId, ai.own);
  // Cachade förklaringar kostar inget och lämnas ut även när budgeten är slut.
  const hit = await cache.get(
    ExplanationService.cacheKey(
      questionId,
      q.version,
      a.selectedLabel,
      ai.scope,
    ),
  );
  if (hit) return { questionId, explanation: hit, cached: true };
  if (!ai.own && !(await withinServerBudget(ctx)))
    throw new HttpError(429, "Månadens AI-budget är förbrukad");

  const images = await loadMediaImages(ctx, a.media);
  try {
    const { explanation, cached } = await new ExplanationService(
      ai.client,
      cache,
    ).explain(
      questionId,
      q.version,
      {
        section: q.section as SectionCode,
        stem: q.stem,
        statements: q.statements,
        passage: a.passageText,
        options: q.options.map((o) => ({ label: o.label, text: o.text })),
        correctLabel: a.correctLabel,
        selectedLabel: a.selectedLabel,
      },
      { images, instructions: ai.instructions, scope: ai.scope },
    );
    return { questionId, explanation, cached };
  } catch (err) {
    aiErrorToHttp(
      err,
      "AI:n kunde inte förklara frågan just nu. Försök igen.",
      ai.source,
    );
  }
}

/** Max antal reflektionsanrop per användare och minut (per serverinstans). */
const REFLECTIONS_PER_MINUTE = 20;
const recentReflections = new Map<string, number[]>();

/**
 * Reflektera med AI efter ett fel svar. Samtalet sparas inte; klienten skickar
 * med tidigare turer. Påverkar varken XP eller statistik.
 */
export async function reflectOnQuestion(
  ctx: ServerContext,
  userId: string,
  sessionId: string,
  input: z.infer<typeof reflectInputSchema>,
): Promise<ReflectResult> {
  const a = await loadAnsweredQuestion(
    ctx,
    userId,
    sessionId,
    input.questionId,
  );
  const q = a.question;
  if (!a.selectedLabel)
    throw new HttpError(409, "Reflektion finns för frågor du har svarat på");
  if (a.selectedLabel === a.correctLabel)
    throw new HttpError(
      409,
      "Du svarade rätt – reflektion finns för frågor du svarat fel på",
    );
  if (q.provenance === "AI_GENERATED")
    throw new HttpError(
      409,
      "AI-uppgifter har redan en förklaring – reflektion finns för frågor ur provbanken",
    );

  const ai = await resolveAi(ctx, userId);
  if (!ai) throw new HttpError(503, NO_AI);
  if (!ai.own && !(await withinServerBudget(ctx)))
    throw new HttpError(429, "Månadens AI-budget är förbrukad");

  const now = ctx.now().getTime();
  const recent = (recentReflections.get(userId) ?? []).filter(
    (t) => now - t < 60_000,
  );
  if (recent.length >= REFLECTIONS_PER_MINUTE)
    throw new HttpError(429, "Vänta en liten stund innan du skriver igen");
  recent.push(now);
  recentReflections.set(userId, recent);

  const images = await loadMediaImages(ctx, a.media);
  try {
    const res = await new ReflectionService(ai.client).reply(
      {
        section: q.section as SectionCode,
        stem: q.stem,
        statements: q.statements,
        passage: a.passageText,
        options: q.options.map((o) => ({ label: o.label, text: o.text })),
        correctLabel: a.correctLabel,
        selectedLabel: a.selectedLabel,
      },
      input.messages as ChatTurn[],
      { images, instructions: ai.instructions, subject: userId },
    );
    if (!ai.own && res.costUsd > 0) {
      // Serverns AI: kostnaden loggas så att månadsbudgeten gäller. Själva samtalet sparas inte.
      await ctx.db.from("ai_evaluations").insert({
        question_id: q.id,
        user_id: userId,
        kind: "reflection",
        prompt_version: `${reflectOnMistakeV1.id}:v${reflectOnMistakeV1.version}`,
        model: res.model,
        output: {} as never,
        cost_usd: res.costUsd,
        status: "ok",
      });
    }
    return { questionId: q.id, reply: res.reply };
  } catch (err) {
    if (
      err instanceof AIError &&
      err.code === "invalid_output" &&
      /turer|Samtalet/.test(err.message)
    ) {
      throw new HttpError(400, err.message);
    }
    aiErrorToHttp(
      err,
      "AI:n kunde inte svara just nu. Försök igen.",
      ai.source,
    );
  }
}
