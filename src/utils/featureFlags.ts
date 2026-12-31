/**
 * Release kill-switch for the paid server-side Gemini API feature.
 * Defaults to `false` so public releases never trigger paid API calls.
 * To re-enable later, set BOTH `VITE_ENABLE_PAID_AI=true` (client build)
 * and `ENABLE_PAID_AI=true` (server runtime).
 */
export const PAID_AI_ENABLED = import.meta.env.VITE_ENABLE_PAID_AI === 'true';
