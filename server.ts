import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_PHOTOS_PER_REQUEST = 10;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_CROPS = new Set(['4:5', '1:1', '16:9', '9:16', 'original']);
const VALID_PLATFORMS = new Set(['Instagram', 'Facebook', 'Stories/Reels', 'LinkedIn']);

interface IncomingPhoto {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  width?: number;
  height?: number;
}

interface SocialReviewRequestBody {
  photos?: unknown;
  lang?: unknown;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractApiErrorMessage(err: unknown, lang: 'cs' | 'en'): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|502|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (status === 403 || status === 401 || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        lang === 'cs'
          ? 'Neplatný nebo chybějící klíč Gemini API. Zkontrolujte nastavení v Settings > Secrets.'
          : 'Invalid or missing Gemini API key. Please check Settings > Secrets.',
    };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        lang === 'cs'
          ? 'Byl překročen limit požadavků Gemini API. Zkuste to za chvíli nebo zkontrolujte tarif v Settings > Secrets.'
          : 'Gemini API rate limit or quota exceeded. Try again shortly or check billing in Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message:
      lang === 'cs'
        ? `AI analýza selhala: ${raw.slice(0, 240)}`
        : `AI analysis failed: ${raw.slice(0, 240)}`,
  };
}

const PAID_AI_ENABLED = process.env.ENABLE_PAID_AI === 'true';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.post('/api/ai/social-review', async (req, res) => {
    const body = (req.body ?? {}) as SocialReviewRequestBody;
    const lang: 'cs' | 'en' = body.lang === 'en' ? 'en' : 'cs';

    if (!PAID_AI_ENABLED) {
      res.status(403).json({
        error:
          lang === 'cs'
            ? 'Placená AI funkce je v této verzi vypnutá.'
            : 'The paid AI feature is disabled in this release.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          lang === 'cs'
            ? 'Klíč GEMINI_API_KEY není nastavený. Přidejte ho v panelu Settings > Secrets.'
            : 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    if (!Array.isArray(body.photos) || body.photos.length === 0) {
      res.status(400).json({
        error:
          lang === 'cs'
            ? 'Nebyla poslána žádná fotka k analýze.'
            : 'No photos were provided for analysis.',
      });
      return;
    }

    const sanitizedPhotos: IncomingPhoto[] = [];
    for (const item of body.photos.slice(0, MAX_PHOTOS_PER_REQUEST)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 180) : 'photo.jpg';
      const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim() : 'image/jpeg';
      const data = typeof obj.data === 'string' ? obj.data.trim() : '';
      if (!id || !data || !ALLOWED_MIME_TYPES.has(mimeType)) continue;
      if (data.length > 2_800_000) continue; // ~2 MB base64 cap per preview image
      sanitizedPhotos.push({
        id,
        name,
        mimeType,
        data,
        width: typeof obj.width === 'number' ? obj.width : undefined,
        height: typeof obj.height === 'number' ? obj.height : undefined,
      });
    }

    if (sanitizedPhotos.length === 0) {
      res.status(400).json({
        error:
          lang === 'cs'
            ? 'Žádný ze zaslaných náhledů nemá podporovaný formát (JPEG/PNG/WebP).'
            : 'None of the provided previews are valid JPEG/PNG/WebP images.',
      });
      return;
    }

    const contentBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    sanitizedPhotos.forEach((p, idx) => {
      const dims = p.width && p.height ? `, original ${p.width}x${p.height}` : '';
      contentBlocks.push({
        type: 'text',
        text: `Photo #${idx + 1} — id: "${p.id}", filename: "${p.name}"${dims}`,
      });
      contentBlocks.push({
        type: 'image',
        mime_type: p.mimeType,
        data: p.data,
      });
    });

    const userPrompt =
      lang === 'cs'
        ? `Analyzuj každou přiloženou fotografii z pohledu atraktivity pro sociální sítě (Instagram, Facebook, Stories/Reels, LinkedIn). Pro každou fotku navrhni konkrétní a praktická vylepšení (ořez/poměr stran, světlo, barvy, kompozice, rušivé prvky), doporuč vhodné nastavení lokálních úprav (autoLevels, autoWhiteBalance, shadowLift, unsharpMask, vibrance) a krátký nápad na popisek. Celý výstup napiš přirozenou češtinou.`
        : `Analyze each attached photo for social media appeal (Instagram, Facebook, Stories/Reels, LinkedIn). For every photo, suggest concrete, practical improvements (crop/aspect ratio, lighting, color mood, composition, distractions), recommend local adjustment toggles (autoLevels, autoWhiteBalance, shadowLift, unsharpMask, vibrance), and write a concise caption idea. Write the entire output in natural English.`;

    contentBlocks.push({ type: 'text', text: userPrompt });

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          lang === 'cs'
            ? 'Jsi praktický fotoeditor pro sociální sítě. Buď stručný, konkrétní a upřímný. Vždy vrať platný JSON přesně podle požadovaného schématu. Nepopisuj fotku obecně, ale dávej přímo aplikovatelné rady, jak zvýšit její vizuální dopad na Facebooku a Instagramu. Vždy zachovej přesné photoId.'
            : 'You are a practical social media photo editor. Be concise, specific, and honest. Always return valid JSON matching the exact schema. Focus on actionable improvements that boost visual stopping power on Facebook and Instagram. Always preserve the exact photoId.',
        input: contentBlocks,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              overallSummary: {
                type: 'string',
                description: 'Short 1-2 sentence overview of how strong this selection is for social media and the top improvement theme.',
              },
              recommendations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    photoId: { type: 'string', description: 'Exact id of the input photo.' },
                    socialScore: {
                      type: 'integer',
                      description: '0-100 score reflecting scroll-stopping social media appeal.',
                    },
                    bestPlatforms: {
                      type: 'array',
                      items: {
                        type: 'string',
                        enum: ['Instagram', 'Facebook', 'Stories/Reels', 'LinkedIn'],
                      },
                    },
                    recommendedCrop: {
                      type: 'string',
                      enum: ['4:5', '1:1', '16:9', '9:16', 'original'],
                    },
                    headline: {
                      type: 'string',
                      description: 'Short punchy verdict/title (max 10 words).',
                    },
                    tips: {
                      type: 'array',
                      items: { type: 'string' },
                      description: '2-3 specific, practical improvement tips.',
                    },
                    suggestedEnhance: {
                      type: 'object',
                      properties: {
                        autoLevels: { type: 'boolean' },
                        autoWhiteBalance: { type: 'boolean' },
                        shadowLift: { type: 'boolean' },
                        unsharpMask: { type: 'boolean' },
                        vibrance: { type: 'boolean' },
                      },
                      required: [
                        'autoLevels',
                        'autoWhiteBalance',
                        'shadowLift',
                        'unsharpMask',
                        'vibrance',
                      ],
                    },
                    captionIdea: {
                      type: 'string',
                      description: 'One short ready-to-post caption idea.',
                    },
                  },
                  required: [
                    'photoId',
                    'socialScore',
                    'bestPlatforms',
                    'recommendedCrop',
                    'headline',
                    'tips',
                    'suggestedEnhance',
                    'captionIdea',
                  ],
                },
              },
            },
            required: ['overallSummary', 'recommendations'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error:
            lang === 'cs'
              ? 'AI nevrátila žádný výstup. Zkuste to prosím znovu.'
              : 'AI returned an empty response. Please try again.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        overallSummary?: unknown;
        recommendations?: unknown;
      };

      const validIdSet = new Set(sanitizedPhotos.map((p) => p.id));
      const rawRecs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
      const recommendations = rawRecs
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null;
          const r = entry as Record<string, unknown>;
          const photoId = typeof r.photoId === 'string' ? r.photoId : '';
          if (!validIdSet.has(photoId)) return null;
          const enhRaw =
            r.suggestedEnhance && typeof r.suggestedEnhance === 'object'
              ? (r.suggestedEnhance as Record<string, unknown>)
              : {};
          const platforms = Array.isArray(r.bestPlatforms)
            ? r.bestPlatforms.filter(
                (p): p is string => typeof p === 'string' && VALID_PLATFORMS.has(p)
              )
            : ['Instagram'];
          const crop =
            typeof r.recommendedCrop === 'string' && VALID_CROPS.has(r.recommendedCrop)
              ? r.recommendedCrop
              : 'original';
          const scoreNum = typeof r.socialScore === 'number' ? Math.round(r.socialScore) : 70;
          const tips = Array.isArray(r.tips)
            ? r.tips.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 4)
            : [];

          return {
            photoId,
            socialScore: Math.max(0, Math.min(100, scoreNum)),
            bestPlatforms: platforms.length > 0 ? platforms : ['Instagram'],
            recommendedCrop: crop,
            headline: typeof r.headline === 'string' ? r.headline : '',
            tips,
            suggestedEnhance: {
              autoLevels: Boolean(enhRaw.autoLevels),
              autoWhiteBalance: Boolean(enhRaw.autoWhiteBalance),
              shadowLift: Boolean(enhRaw.shadowLift),
              unsharpMask: Boolean(enhRaw.unsharpMask),
              vibrance: Boolean(enhRaw.vibrance),
            },
            captionIdea: typeof r.captionIdea === 'string' ? r.captionIdea : '',
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      res.json({
        overallSummary: typeof parsed.overallSummary === 'string' ? parsed.overallSummary : '',
        recommendations,
        analyzedAt: Date.now(),
      });
    } catch (err) {
      const mapped = extractApiErrorMessage(err, lang);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post' as const,
          transform(code: string, id: string) {
            if (id.replace(/\\/g, '/').includes('/vite/dist/client/client.mjs')) {
              return {
                code: code.replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* Vite HMR WebSocket disabled in AI Studio middleware mode */'
                ),
                map: null,
              };
            }
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lighttable server listening on http://localhost:${PORT}`);
  });
}

void startServer();
