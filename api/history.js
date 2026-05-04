const RANGE_INTERVAL = {
  '1d': '5m',
  '1mo': '1d',
  '6mo': '1d',
  ytd: '1d',
  '1y': '1d',
};

const SYMBOL_RE = /^[A-Z0-9.^=-]{1,16}$/;

function isKoreaSymbol(symbol) {
  return /\.K[QS]$/.test(symbol) || /^[0-9A-Z]{6}\.K[QS]$/.test(symbol);
}

function koreaCode(symbol) {
  return symbol.replace(/\.K[QS]$/, '');
}

function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function rangeStart(range) {
  const now = new Date();
  const start = new Date(now);
  if (range === '1d') start.setDate(start.getDate() - 7);
  else if (range === '1mo') start.setMonth(start.getMonth() - 1);
  else if (range === '6mo') start.setMonth(start.getMonth() - 6);
  else if (range === '1y') start.setFullYear(start.getFullYear() - 1);
  else if (range === 'ytd') start.setMonth(0, 1);
  return start;
}

async function fetchChart(symbol, range) {
  const interval = RANGE_INTERVAL[range] || '1d';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${encodeURIComponent(range)}`;
  const upstream = await fetch(url, {
    headers: {
      accept: 'application/json,text/plain,*/*',
      'user-agent': 'Mozilla/5.0 (compatible; SectorDashboard/2.1; +https://vercel.app)',
    },
  });
  if (!upstream.ok) return null;

  const json = await upstream.json();
  const result = json?.chart?.result?.[0];
  const timestamps = result?.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const out = {};

  timestamps.forEach((t, i) => {
    const close = closes[i];
    if (close == null) return;
    const d = new Date(t * 1000);
    out[range === '1d' ? d.toISOString() : d.toISOString().slice(0, 10)] = close;
  });

  return Object.keys(out).length ? out : null;
}

function parseNaverSise(text, range) {
  const rows = [...text.matchAll(/\[\s*"?(?<date>\d{8})"?\s*,\s*(?<open>[-\d.]+)\s*,\s*(?<high>[-\d.]+)\s*,\s*(?<low>[-\d.]+)\s*,\s*(?<close>[-\d.]+)\s*,/g)];
  const out = {};
  rows.forEach(match => {
    const date = match.groups.date;
    const close = Number(match.groups.close);
    if (!Number.isFinite(close)) return;
    const key = range === '1d'
      ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T00:00:00.000Z`
      : `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    out[key] = close;
  });
  return Object.keys(out).length ? out : null;
}

async function fetchNaverChart(symbol, range) {
  const code = koreaCode(symbol);
  const start = ymd(rangeStart(range));
  const end = ymd(new Date());
  const url = `https://api.finance.naver.com/siseJson.naver?symbol=${encodeURIComponent(code)}&requestType=1&startTime=${start}&endTime=${end}&timeframe=day`;
  const upstream = await fetch(url, {
    headers: {
      accept: 'text/plain,*/*',
      referer: `https://finance.naver.com/item/sise_day.naver?code=${encodeURIComponent(code)}`,
      'user-agent': 'Mozilla/5.0 (compatible; SectorDashboard/2.2; +https://vercel.app)',
    },
  });
  if (!upstream.ok) return null;
  return parseNaverSise(await upstream.text(), range);
}

async function fetchBestChart(symbol, range) {
  const yahoo = await fetchChart(symbol, range);
  if (yahoo) return yahoo;
  if (isKoreaSymbol(symbol)) return fetchNaverChart(symbol, range);
  return null;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        results[index] = await worker(items[index]);
      } catch {
        results[index] = null;
      }
    }
  });
  await Promise.all(workers);
  return results;
}

module.exports = async function handler(req, res) {
  const range = String(req.query?.range || '6mo');
  const symbols = String(req.query?.symbols || '')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(Boolean)
    .filter(s => SYMBOL_RE.test(s))
    .slice(0, 120);

  if (!RANGE_INTERVAL[range]) {
    res.status(400).json({ error: 'Unsupported range' });
    return;
  }
  if (!symbols.length) {
    res.status(400).json({ error: 'Missing symbols' });
    return;
  }

  const unique = [...new Set(symbols)];
  const rows = await mapLimit(unique, 12, async symbol => [symbol, await fetchBestChart(symbol, range)]);
  const result = {};
  const missing = [];

  rows.forEach(row => {
    if (!row) return;
    const [symbol, data] = row;
    if (data) result[symbol] = data;
    else missing.push(symbol);
  });

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  res.status(200).json({ range, count: Object.keys(result).length, result, missing });
};
