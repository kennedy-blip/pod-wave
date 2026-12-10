const MAX_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 25000;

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

async function fetchFeed(initialUrl) {
  let target = validateTarget(initialUrl);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const upstream = await fetch(target, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; POD-WAVE/1.0)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, audio/*, */*',
      },
    });

    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get('location');
      if (!location) throw new Error('Feed provider returned a redirect without a destination');
      if (redirects === MAX_REDIRECTS) throw new Error('Too many redirects from feed provider');
      target = validateTarget(new URL(location, target).toString());
      continue;
    }
    if (!upstream.ok) {
      const error = new Error(`Feed provider returned HTTP ${upstream.status}`);
      error.statusCode = 502;
      throw error;
    }

    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > MAX_BYTES) {
      const error = new Error('Feed response exceeds the 20 MB limit');
      error.statusCode = 413;
      throw error;
    }

    const chunks = [];
    let total = 0;
    if (upstream.body) {
      for await (const chunk of upstream.body) {
        const part = Buffer.from(chunk);
        total += part.length;
        if (total > MAX_BYTES) {
          await upstream.body.cancel().catch(() => {});
          const error = new Error('Feed response exceeds the 20 MB limit');
          error.statusCode = 413;
          throw error;
        }
        chunks.push(part);
      }
    }
    return {
      body: Buffer.concat(chunks),
      contentType: upstream.headers.get('content-type') || 'application/octet-stream',
    };
  }
  throw new Error('Unable to fetch feed');
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const rawUrl = getRequestUrl(req);
    if (!rawUrl) return res.status(400).json({ error: 'Missing url parameter' });
    const result = await fetchFeed(rawUrl);
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.setHeader('X-Podwave-Proxy', 'feed-proxy');
    return res.status(200).send(result.body);
  } catch (error) {
    const status = Number.isInteger(error?.statusCode) ? error.statusCode : 502;
    console.error('[pod-wave proxy]', error?.stack || error?.message || error);
    return res.status(status).json({
      error: error?.name === 'TimeoutError' ? 'Feed provider timed out' : (error?.message || 'Feed fetch failed'),
    });
  }
}
