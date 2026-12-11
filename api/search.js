export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const query = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  const country = typeof req.query?.country === 'string' ? req.query.country.trim().toUpperCase() : '';
  if (!query) return res.status(400).json({ error: 'q parameter required' });

  const params = new URLSearchParams({ media: 'podcast', entity: 'podcast', limit: '15', term: query });
  if (/^[A-Z]{2}$/.test(country)) params.set('country', country);

  try {
    const upstream = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
      headers: { 'User-Agent': 'POD-WAVE/1.0 (podcast discovery)', Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: `Podcast directory returned HTTP ${upstream.status}` });
    }
    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('json')) {
      return res.status(502).json({ error: 'Podcast directory returned an unexpected response format' });
    }
    const payload = await upstream.json();
    const results = (Array.isArray(payload.results) ? payload.results : [])
      .filter((item) => typeof item.feedUrl === 'string' && item.feedUrl)
      .map((item) => ({
        title: item.collectionName || item.trackName || 'Podcast',
        author: item.artistName || '',
        feedUrl: item.feedUrl,
        artworkUrl: item.artworkUrl100 || item.artworkUrl60 || null,
        genres: Array.isArray(item.genres) ? item.genres : [],
      }));
    return res.status(200).json({ results, source: 'Apple Podcasts Search API' });
  } catch (error) {
    console.error('[pod-wave search]', error?.message || error);
    return res.status(502).json({
      error: error?.name === 'TimeoutError' ? 'Podcast search timed out. Try again.' : 'Podcast search is temporarily unavailable.',
    });
  }
}
