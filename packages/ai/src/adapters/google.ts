import { ApiError, GoogleGenAI } from "@google/genai";
import { portableJsonSchema, parseJsonOutput } from "../json-schema";
import {
  AIError,
  estimateCost,
  type GenerateRequest,
  type GenerateResult,
  type KeyedAIProvider,
} from "../provider";

export interface GoogleProviderOptions {
  apiKey: string;
  model: string;
  /** För tester: en färdig klient. */
  client?: Pick<GoogleGenAI, "models">;
}

const NON_TEXT =
  /(embedding|image|imagen|tts|live|audio|veo|aqa|learnlm|robotics|computer-use)/i;

/** Sorteringsnyckel: högre version först, stabila före preview/experimentella. */
function rank(id: string): [number, number] {
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/);
  const version = m ? Number(m[1]) : 0;
  const unstable = /(preview|exp|latest)/i.test(id) ? 1 : 0;
  return [version, -unstable];
}

/**
 * Gemini-adapter (Google Gen AI SDK) för användarens egen nyckel. Svaret begärs
 * som JSON enligt schemat och valideras mot Zod-schemat. Endast på servern.
 */
export class GoogleProvider implements KeyedAIProvider {
  readonly name = "google";
  private readonly client: Pick<GoogleGenAI, "models">;
  private readonly model: string;

  constructor(opts: GoogleProviderOptions) {
    if (typeof window !== "undefined")
      throw new Error("GoogleProvider får inte användas i webbläsaren");
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
    this.model = opts.model;
  }

  async listModels(): Promise<string[]> {
    try {
      const ids: string[] = [];
      const pager = await this.client.models.list({
        config: { pageSize: 100 },
      });
      for await (const m of pager) {
        const id = (m.name ?? "").replace(/^models\//, "");
        const canGenerate =
          !m.supportedActions || m.supportedActions.includes("generateContent");
        if (id.startsWith("gemini-") && canGenerate && !NON_TEXT.test(id))
          ids.push(id);
        if (ids.length >= 300) break;
      }
      return ids.sort((a, b) => {
        const [va, sa] = rank(a);
        const [vb, sb] = rank(b);
        return vb - va || sb - sa || a.localeCompare(b);
      });
    } catch (err) {
      throw mapError(err, "Kunde inte kontrollera nyckeln just nu");
    }
  }

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    let maxOutputTokens = req.maxTokens ?? 16000;
    let useSchema = true;
    try {
      // Högst ett omförsök per orsak: avklippt svar (tankarna räknas in i
      // maxOutputTokens) och schema som modellen inte godtar.
      for (let attempt = 0; attempt < 3; attempt++) {
        let response;
        try {
          response = await this.call(req, maxOutputTokens, useSchema);
        } catch (err) {
          if (useSchema && isSchemaRejection(err)) {
            useSchema = false;
            continue;
          }
          throw err;
        }
        const block = response.promptFeedback?.blockReason;
        const finish = response.candidates?.[0]?.finishReason;
        if (block || finish === "SAFETY" || finish === "PROHIBITED_CONTENT") {
          throw new AIError("Modellen avböjde förfrågan", "refused");
        }
        const data = parseJsonOutput(response.text, req.schema);
        if (data === null && finish === "MAX_TOKENS") {
          if (maxOutputTokens < MAX_OUTPUT_CAP) {
            maxOutputTokens = Math.min(maxOutputTokens * 2, MAX_OUTPUT_CAP);
            continue;
          }
          throw new AIError(
            "Svaret blev för långt för modellen",
            "invalid_output",
            true,
          );
        }
        if (data === null)
          throw new AIError("Svaret kunde inte tolkas", "invalid_output", true);
        const usage = {
          inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
          outputTokens:
            (response.usageMetadata?.candidatesTokenCount ?? 0) +
            (response.usageMetadata?.thoughtsTokenCount ?? 0),
        };
        return {
          data,
          model: response.modelVersion ?? this.model,
          usage,
          costUsd: estimateCost(this.model, usage),
        };
      }
      throw new AIError(
        "Svaret blev för långt för modellen",
        "invalid_output",
        true,
      );
    } catch (err) {
      throw mapError(err, "Okänt fel", this.model);
    }
  }

  private call<T>(
    req: GenerateRequest<T>,
    maxOutputTokens: number,
    useSchema: boolean,
  ) {
    const schemaHint = useSchema
      ? ""
      : `\n\nSvara ENDAST med ett JSON-objekt som följer detta JSON Schema:\n${JSON.stringify(portableJsonSchema(req.schema))}`;
    return this.client.models.generateContent({
      model: this.model,
      contents: [
        {
          role: "user",
          parts: [
            ...(req.images ?? []).map((img) => ({
              inlineData: { mimeType: img.mediaType, data: img.data },
            })),
            { text: req.prompt },
          ],
        },
        ...(req.followUp ?? []).map((t) => ({
          role: t.role === "assistant" ? "model" : "user",
          parts: [{ text: t.content }],
        })),
      ],
      config: {
        systemInstruction: req.system + schemaHint,
        maxOutputTokens,
        responseMimeType: "application/json",
        ...(useSchema
          ? { responseJsonSchema: portableJsonSchema(req.schema) }
          : {}),
      },
    });
  }
}

const MAX_OUTPUT_CAP = 32000;

function isSchemaRejection(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 400 &&
    !/api key/i.test(err.message) &&
    /(response_?json_?schema|responseSchema|response_schema|json schema|Invalid JSON payload|schema)/i.test(
      err.message,
    )
  );
}

function mapError(err: unknown, fallback: string, model?: string): AIError {
  if (err instanceof AIError) return err;
  if (err instanceof ApiError) {
    const name = model ? `Modellen ${model}` : "Modellen";
    const paidOnly =
      !/api key/i.test(err.message) &&
      (((err.status === 400 || err.status === 403) &&
        /(FAILED_PRECONDITION|billing|free tier|not available|paid)/i.test(
          err.message,
        )) ||
        (err.status === 429 && /limit:\s*0\b/i.test(err.message)));
    if (paidOnly) {
      return new AIError(
        `${name} kräver betald nivå hos Google. Byt till en Flash-modell under Inställningar.`,
        "model_unavailable",
      );
    }
    // Google svarar 400 "API key not valid" för felaktiga nycklar.
    if (
      err.status === 401 ||
      err.status === 403 ||
      (err.status === 400 && /api key/i.test(err.message))
    ) {
      return new AIError("API-nyckeln godtas inte av Google", "invalid_key");
    }
    if (err.status === 429)
      return new AIError(
        "Leverantören begränsar anropen",
        "rate_limited",
        true,
      );
    if (err.status === 404) {
      return new AIError(
        `${name} finns inte för den här nyckeln. Välj en annan modell under Inställningar.`,
        "model_unavailable",
      );
    }
    return new AIError(
      `AI-leverantörsfel (${err.status}): ${err.message}`,
      "provider_error",
      err.status >= 500,
    );
  }
  return new AIError(
    err instanceof Error ? err.message : fallback,
    "provider_error",
    true,
  );
}
