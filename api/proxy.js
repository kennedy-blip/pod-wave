const MAX_FEED_BYTES = 20 * 1024 * 1024;
const MAX_MEDIA_BYTES = 512 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 120000;

function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number);
    if (octets.some((part) => part > 255)) return true;
    const [a, b] = octets;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.includes(':')) {
    const h = host.toLowerCase();
    return h === '::' || h === '::1' || h.startsWith('fc') || h.startsWith('fd') ||
      /^fe[89ab]/.test(h) || h.startsWith('::ffff:');
  }
  return false;
}

function getRequestUrl(req) {
  const raw = req?.query?.url;
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0];
  try {
    return new URL(req.url, 'https://pod-wave.invalid').searchParams.get('url');
  } catch {
    return null;
  }
}

function validateTarget(value) {
  let target;
  try { target = new URL(value); } catch { throw new Error('Invalid feed URL'); }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Only public HTTP(S) feed URLs are allowed');
  if (target.username || target.password) throw new Error('Feed URLs with credentials are not allowed');
  if (isPrivateHost(target.hostname)) throw new Error('Private or local network hosts are blocked');
  return target;
}

function copyHeader(upstream, res, name, outputName = name) {
  const value = upstream.headers.get(name);
  if (value) res.setHeader(outputName, value);
}

async function fetchUpstream(initialUrl, req, signal) {
  let target = validateTarget(initialUrl);
  const forwarded = {};
  for (const name of ['range', 'if-range', 'if-none-match', 'if-modified-since']) {
    const value = req.headers?.[name];
    if (typeof value === 'string') forwarded[name] = value;
  }

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const upstream = await fetch(target, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, audio/*, */*',
        'Accept-Encoding': 'identity',
        ...forwarded,
      },
    });

    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get('location');
      if (!location) throw new Error('Feed provider returned a redirect without a destination');
      if (redirects === MAX_REDIRECTS) throw new Error('Too many redirects from feed provider');
      target = validateTarget(new URL(location, target).toString());
      continue;
    }
    return { upstream, target };
  }
  throw new Error('Unable to fetch feed');
}

function isMediaResponse(target, contentType) {
  return /^audio\//i.test(contentType) ||
    /^video\//i.test(contentType) ||
    /\.(mp3|m4a|m4b|aac|ogg|opus|wav|flac|mp4|m4v|webm)(?:$|[?#])/i.test(target.href);
}

async function streamResponse(upstream, res, maxBytes) {
  const declaredLength = Number(upstream.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) {
    await upstream.body?.cancel().catch(() => {});
    const error = new Error(`Response exceeds the ${Math.floor(maxBytes / 1024 / 1024)} MB limit`);
    error.statusCode = 413;
    throw error;
  }

  if (!upstream.body) return res.end();
  const reader = upstream.body.getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        if (!res.headersSent) {
          const error = new Error(`Response exceeds the ${Math.floor(maxBytes / 1024 / 1024)} MB limit`);
          error.statusCode = 413;
          throw error;
        }
        res.destroy(new Error('Upstream response exceeded proxy limit'));
        return;
      }
      if (!res.write(Buffer.from(value))) {
        await new Promise((resolve) => res.once('drain', resolve));
      }
    }
    res.end();
  } finally {
    reader.releaseLock();
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, If-Range');
  res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const controller = new AbortController();
  let stage = 'read_request';
  const timeout = setTimeout(() => controller.abort(new Error('Upstream request timed out')), TIMEOUT_MS);
  res.on('close', () => {
    if (!res.writableEnded) controller.abort(new Error('Client disconnected'));
  });

  try {
    stage = 'read_request';
    const rawUrl = getRequestUrl(req);
    if (!rawUrl) return res.status(400).json({ error: 'Missing url parameter' });

    stage = 'fetch_upstream';
    const { upstream, target } = await fetchUpstream(rawUrl, req, controller.signal);
    if (!upstream.ok && upstream.status !== 206 && upstream.status !== 304) {
      await upstream.body?.cancel().catch(() => {});
      const error = new Error(`Feed provider returned HTTP ${upstream.status}`);
      error.statusCode = 502;
      throw error;
    }

    stage = 'prepare_response';
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const media = isMediaResponse(target, contentType);
    const status = upstream.status;
    res.statusCode = status;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', media ? 'public, max-age=3600' : 'public, max-age=300, stale-while-revalidate=600');
    res.setHeader('X-Podwave-Proxy', media ? 'range-streaming-media-proxy' : 'feed-proxy');
    for (const name of ['accept-ranges', 'content-length', 'content-range', 'etag', 'last-modified']) {
      copyHeader(upstream, res, name);
    }

    if (status === 304 || req.method === 'HEAD') {
      await upstream.body?.cancel().catch(() => {});
      return res.end();
    }

    stage = 'stream_response';
    return await streamResponse(upstream, res, media ? MAX_MEDIA_BYTES : MAX_FEED_BYTES);
  } catch (error) {
    if (res.headersSent || res.destroyed) {
      if (!res.destroyed) res.destroy(error);
      return;
    }
    const status = Number.isInteger(error?.statusCode) ? error.statusCode : 502;
    console.error('[pod-wave proxy]', JSON.stringify({ stage, name: error?.name, message: error?.message, stack: error?.stack }));
    return res.status(status).json({
      error: error?.name === 'TimeoutError' || controller.signal.aborted
        ? 'Feed provider timed out or the request was cancelled'
        : (error?.message || 'Feed fetch failed'),
      stage,
      name: error?.name || 'Error',
    });
  } finally {
    clearTimeout(timeout);
  }
}
