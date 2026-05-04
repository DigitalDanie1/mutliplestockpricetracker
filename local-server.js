const http = require('http');
const fs = require('fs');
const path = require('path');
const yahoo = require('./api/yahoo');
const history = require('./api/history');

const root = __dirname;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

function adapt(handler, req, res, url) {
  req.query = Object.fromEntries(url.searchParams.entries());
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = obj => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  res.send = body => res.end(body);
  return handler(req, res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/yahoo') return adapt(yahoo, req, res, url);
  if (url.pathname === '/api/history') return adapt(history, req, res, url);

  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const target = path.resolve(root, file);
  if (!target.startsWith(root)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }
  fs.readFile(target, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    res.setHeader('Content-Type', mime[path.extname(target)] || 'application/octet-stream');
    res.end(data);
  });
});

const port = Number(process.env.PORT || 4173);
server.listen(port, () => {
  console.log(`Sector dashboard v2.2 running at http://localhost:${port}`);
});
