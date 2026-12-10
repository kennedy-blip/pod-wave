const MAX_BYTES = 20 * 1024 * 1024;

function isPrivateHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h.endsWith('.local')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (/^169\.254\./.test(h) || /^0\./.test(h)) return true;
  return false;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const rawUrl = req.query?.url;
  if (!rawUrl || typeof rawUrl !== 'string') {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return res.status(400).json({ error: 'Only public http(s) URLs allowed' });
  }
  if (isPrivateHost(parsed.hostname)) {
    return res.status(400).json({ error: 'SSRF guard: private/loopback host blocked' });
  }

  try {
    const upstream = await fetch(rawUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; POD-WAVE/1.0; +https://pod-wave.app)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, audio/*, */*',
      },
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: `Upstream returned HTTP ${upstream.status}` });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTES) {
      return res.status(413).json({ error: '20 MB cap exceeded' });
    }

    const ctype = upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', ctype);
    res.setHeader('X-Podwave-Proxy', 'your feeds, fetched for you - no catalog provided');
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(502).json({ error: `Upstream fetch failed: ${err?.message || String(err)}` });
  }
}
