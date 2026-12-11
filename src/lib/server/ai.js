import { createHash } from 'node:crypto';

// Vercel instances can be short-lived. This fallback is best-effort;
// configure Upstash for a shared, distributed rate limit.
const localWindows = new Map();
const LOCAL_MAX_KEYS = 5000;

export function cleanText(value, maxLength = 10000) {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export async function enforceAiRateLimit(req, res, scope, max = 5, windowSeconds = 60) {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const forwarded = req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || 'unknown';
  const ip = String(forwarded).split(',')[0].trim().slice(0, 128) || 'unknown';
  const digest = createHash('sha256').update(ip).digest('hex').slice(0, 24);
  const key = 'podwave:' + scope + ':' + digest;

  if (url && token) {
    try {
      const response = await fetch(url + '/pipeline', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', key], ['EXPIRE', key, windowSeconds, 'NX'], ['TTL', key]]),
      });
      const commands = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(commands) || commands.some((item) => item?.error)) {
        throw new Error('rate limit store unavailable');
      }
      const count = Number(commands[0]?.result);
      const ttl = Number(commands[2]?.result);
      if (!Number.isFinite(count)) throw new Error('invalid rate limit response');
      if (count > max) {
        res.setHeader('Retry-After', String(Number.isFinite(ttl) && ttl > 0 ? ttl : windowSeconds));
        res.status(429).json({ error: 'You have reached the AI request limit. Try again shortly.' });
        return false;
      }
      return true;
    } catch (error) {
      console.error('[pod-wave ai protection]', error?.message);
      res.status(503).json({ error: 'AI request protection is temporarily unavailable. Try again shortly.' });
      return false;
    }
  }

  // Keep AI usable on deployments without Redis. This per-instance window
  // is not globally distributed, but still limits bursts on each warm instance.
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const previous = localWindows.get(key);
  const current = !previous || now - previous.startedAt >= windowMs
    ? { startedAt: now, count: 0 }
    : previous;
  current.count += 1;
  localWindows.set(key, current);

  if (localWindows.size > LOCAL_MAX_KEYS) {
    for (const [storedKey, entry] of localWindows) {
      if (now - entry.startedAt >= windowMs) localWindows.delete(storedKey);
    }
    if (localWindows.size > LOCAL_MAX_KEYS) localWindows.delete(localWindows.keys().next().value);
  }

  if (current.count > max) {
    const retry = Math.max(1, Math.ceil((windowMs - (now - current.startedAt)) / 1000));
    res.setHeader('Retry-After', String(retry));
    res.status(429).json({ error: 'You have reached the AI request limit. Try again shortly.' });
    return false;
  }
  return true;
}

export async function groqChat(messages, { apiKey, temperature = 0.2, maxTokens = 1200, json = false, timeoutMs = 30000 } = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key || key.length > 512) {
    throw Object.assign(new Error('Connect your Groq API key in Settings to use AI features.'), { statusCode: 401 });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        messages,
        temperature,
        max_completion_tokens: maxTokens,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(
        new Error(response.status === 429
          ? 'Groq is busy or its rate limit has been reached.'
          : 'Groq could not complete this request. Check the model and account quota.'),
        { statusCode: response.status === 429 ? 429 : 502 },
      );
    }
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new Error('Groq returned an empty response.');
    return content;
  } catch (error) {
    if (error?.name === 'AbortError') throw Object.assign(new Error('The Groq request timed out.'), { statusCode: 504 });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
