export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  return res.status(200).json({
    ok: true,
    service: 'pod-wave-api',
    proxy: 'native-node-serverless',
    revision: process.env.VERCEL_GIT_COMMIT_SHA || 'revision-unavailable',
  });
}
