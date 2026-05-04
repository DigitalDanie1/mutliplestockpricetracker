const ALLOWED_HOSTS = new Set([
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
]);

module.exports = async function handler(req, res) {
  const rawUrl = req.query?.url;

  if (!rawUrl || typeof rawUrl !== 'string') {
    res.status(400).json({ error: 'Missing url' });
    return;
  }

  let target;
  try {
    target = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: 'Invalid url' });
    return;
  }

  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.has(target.hostname)) {
    res.status(403).json({ error: 'Only Yahoo Finance query endpoints are allowed' });
    return;
  }

  try {
    const upstream = await fetch(target.toString(), {
      headers: {
        accept: 'application/json,text/plain,*/*',
        'user-agent': 'Mozilla/5.0 (compatible; SectorDashboard/2.1; +https://vercel.app)',
      },
    });

    const text = await upstream.text();
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    res.status(upstream.status).send(text);
  } catch (error) {
    res.status(502).json({ error: 'Yahoo proxy request failed' });
  }
};
