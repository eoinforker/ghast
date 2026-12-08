import Anthropic from '@anthropic-ai/sdk';
import * as fs from 'node:fs';
import { CaptureNote, Settings } from '../core/types';

// Optional, with your own key. Ghast describes what a capture shows so it
// can be found and grouped. It states facts only: it never writes a reason,
// and nothing in the app depends on it.

const PROMPT = `You are labelling a designer's screen capture for their private archive.
Describe only what is visibly there. Never guess at intent, reasons or quality.
Reply with one JSON object and nothing else:
{"title": "3-6 word name for what this is", "seen": "one factual sentence, under 20 words", "topic": "one or two words for the area of work, e.g. Onboarding, Identity, Research", "tags": ["2-4 lowercase tags"], "visibleText": "the most prominent text in the picture, under 200 characters, or empty"}`;

export async function describeCapture(ai: Settings['ai'], imagePath: string, hint?: string): Promise<CaptureNote | null> {
  if (ai.provider === 'none' || !ai.key) return null;
  const ext = imagePath.split('.').pop()!.toLowerCase();
  const media = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
  if (!['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return null;
  const data = fs.readFileSync(imagePath).toString('base64');
  const ask = hint ? `${PROMPT}\n\nWhere it was captured: ${hint}` : PROMPT;
  const text = ai.provider === 'anthropic' ? await askClaude(ai, media, data, ask) : await askGemini(ai, media, data, ask);
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const j = JSON.parse(text.slice(start, end + 1));
  if (typeof j.seen !== 'string' || !j.seen.trim()) return null;
  return {
    seen: j.seen.trim(), title: str(j.title), topic: str(j.topic), visibleText: str(j.visibleText),
    tags: Array.isArray(j.tags) ? j.tags.filter((t: unknown) => typeof t === 'string').slice(0, 5) : [],
    model: ai.provider === 'anthropic' ? (ai.model || 'claude-opus-5-5') : (ai.model || 'gemini-flash-latest'),
    createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

async function askClaude(ai: Settings['ai'], media: string, data: string, ask: string): Promise<string> {
  const client = new Anthropic({ apiKey: ai.key });
  const response = await client.beta.messages.create({
    model: ai.model || 'claude-opus-5-5',
    max_tokens: 1024,
    output_config: { effort: 'low' },
    // If the model declines, the API reruns the request on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: media as 'image/png', data } },
        { type: 'text', text: ask },
      ],
    }],
  } as any);
  if (response.stop_reason === 'refusal') return '';
  let out = '';
  for (const block of response.content) if (block.type === 'text') out += block.text;
  return out;
}

async function askGemini(ai: Settings['ai'], media: string, data: string, ask: string): Promise<string> {
  const model = ai.model || 'gemini-flash-latest';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': ai.key! },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: media, data } }, { text: ask }] }], generationConfig: { responseMimeType: 'application/json' } }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j: any = await res.json();
  return j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
}

export const modelOf = (ai: Settings['ai']) => ai.model || (ai.provider === 'anthropic' ? 'claude-opus-5-5' : 'gemini-flash-latest');

/**
 * Ask's one call: words in, words out. The caller decides what the words
 * are (titles and whys, see core/ask.ts) and checks everything that comes
 * back; this only carries them. Null when no key is set.
 */
export async function planAsk(ai: Settings['ai'], system: string, prompt: string): Promise<string | null> {
  if (ai.provider === 'none' || !ai.key) return null;
  if (ai.provider === 'gemini') {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelOf(ai))}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(40_000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': ai.key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
    });
    if (!res.ok) throw new Error(`Gemini returned an error (${res.status}).`);
    const j: any = await res.json();
    return j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  }
  // A person is waiting on this: one retry, and give up after forty seconds rather than ten minutes.
  const client = new Anthropic({ apiKey: ai.key, timeout: 40_000, maxRetries: 1 });
  const response = await client.beta.messages.create({
    model: modelOf(ai),
    max_tokens: 8000,
    output_config: { effort: 'low' },
    // If the model declines, the API reruns the request on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content: prompt }],
  } as any);
  if (response.stop_reason === 'refusal') return '';
  let out = '';
  for (const block of response.content) if (block.type === 'text') out += block.text;
  return out;
}

export function aiErrorMessage(error: unknown): string {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'Claude took too long.';
  if (error instanceof Anthropic.APIConnectionError) return 'Claude could not be reached.';
  if (error instanceof Error && error.name === 'TimeoutError') return 'The model took too long.';
  if (error instanceof Anthropic.AuthenticationError) return 'That Claude key was not accepted.';
  if (error instanceof Anthropic.RateLimitError) return 'Claude is rate limiting this key. Try again in a moment.';
  if (error instanceof Anthropic.APIError) return `Claude returned an error (${error.status ?? 'network'}).`;
  return error instanceof Error ? error.message : String(error);
}

/**
 * A voice note put into words, when the person has set a key that can
 * listen. Gemini takes sound; Claude doesn't, so with a Claude key the
 * note simply stays a voice. What comes back is what was heard, kept
 * apart from the why: it is never written into it.
 */
export async function transcribe(ai: Settings['ai'], wav: Buffer, prompt: string): Promise<string | null> {
  if (ai.provider !== 'gemini' || !ai.key) return null;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelOf(ai))}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(60_000),
    headers: { 'content-type': 'application/json', 'x-goog-api-key': ai.key },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'audio/wav', data: wav.toString('base64') } }, { text: prompt }] }] }),
  });
  if (!res.ok) throw new Error(`Gemini returned an error (${res.status}).`);
  const j: any = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  return typeof text === 'string' ? text.trim() : null;
}

/** Whether a key is set that can put a voice into words. */
export const canTranscribe = (ai: Settings['ai']) => ai.provider === 'gemini' && !!ai.key;
