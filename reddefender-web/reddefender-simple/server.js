const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'sites.json');
const HTML_FILE = path.join(__dirname, 'public', 'index.html');

function loadSites() {
  try {
    if (!fs.existsSync(DB_FILE)) return [];
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSites(list) {
  fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/sites' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, sites: loadSites() });
  }

  if (urlPath === '/api/sites' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        const owner = String(data.owner || 'Клиент').trim() || 'Клиент';
        let siteUrl = String(data.url || '').trim();
        if (!siteUrl) return sendJson(res, 400, { ok: false, error: 'Въведи линк.' });
        if (!/^https?:\/\//i.test(siteUrl)) siteUrl = 'https://' + siteUrl;

        const sites = loadSites();
        const item = {
          id: Date.now(),
          owner,
          url: siteUrl,
          status: 'PROTECTED',
          addedAt: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        sites.unshift(item);
        saveSites(sites);
        return sendJson(res, 200, { ok: true, site: item });
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Невалидни данни.' });
      }
    });
    return;
  }

  if (urlPath.startsWith('/api/sites/') && req.method === 'DELETE') {
    const id = Number(urlPath.split('/').pop());
    const sites = loadSites().filter((s) => s.id !== id);
    saveSites(sites);
    return sendJson(res, 200, { ok: true });
  }

  fs.readFile(HTML_FILE, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Error loading index.html');
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[REDDEFENDER ZERO-DEPS] Listening on 0.0.0.0:${PORT}`);
});
