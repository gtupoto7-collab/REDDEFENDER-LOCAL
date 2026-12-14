const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'sites.json');

const HTML_PAGE = `<!DOCTYPE html>
<html lang="bg">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>REDDEFENDER | RED SOFTWARE TEAM LTD</title>
  <style>
    body { margin:0; background:#07070b; color:#f4f5f9; font-family:'Segoe UI',Roboto,Arial,sans-serif; }
    .wrap { max-width:920px; margin:0 auto; padding:36px 20px; }
    h1 { font-size:2.2rem; margin:0 0 6px; }
    h1 span { color:#ff1e38; }
    p.sub { color:#9c9eb0; margin:0 0 24px; }
    .box { background:#0f1018; border:1px solid #242636; border-radius:12px; padding:20px; margin-bottom:18px; }
    form { display:flex; gap:10px; flex-wrap:wrap; }
    input { flex:1; min-width:180px; background:#07070b; border:1px solid #2b2e42; color:#fff; padding:11px 14px; border-radius:8px; font-size:0.95rem; }
    button { background:#ff1e38; color:#fff; border:none; padding:11px 20px; border-radius:8px; font-weight:800; cursor:pointer; }
    .row { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:11px 0; border-bottom:1px solid #1d1f2d; flex-wrap:wrap; }
    .row:last-child { border-bottom:none; }
    .badge { color:#00e676; border:1px solid #00e676; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:800; margin-left:8px; }
    .del { background:#222434; font-size:0.8rem; padding:6px 12px; }
    a { color:#ff5468; text-decoration:none; font-weight:700; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>🛡️ RED<span>DEFENDER</span></h1>
    <p class="sub">RED SOFTWARE TEAM LTD · Добавяне на клиентски линкове</p>
    <div class="box">
      <form id="addForm">
        <input type="text" id="owner" placeholder="Име / Фирма" required />
        <input type="text" id="url" placeholder="Линк на сайта (https://...)" required />
        <button type="submit">+ Добави</button>
      </form>
    </div>
    <div class="box" id="list">Зареждане...</div>
  </div>
  <script>
    const list = document.getElementById('list');
    async function load() {
      const r = await fetch('/api/sites');
      const d = await r.json();
      if (!d.sites || !d.sites.length) {
        list.innerHTML = '<span style="color:#9c9eb0;">Няма добавени сайтове още.</span>';
        return;
      }
      list.innerHTML = d.sites.map(s => \`
        <div class="row">
          <div><strong>\${s.owner}</strong> · <a href="\${s.url}" target="_blank" rel="noopener">\${s.url}</a><span class="badge">\${s.status}</span></div>
          <div><small style="color:#9c9eb0; margin-right:10px;">\${s.addedAt}</small><button class="del" onclick="delItem(\${s.id})">Махни</button></div>
        </div>
      \`).join('');
    }
    document.getElementById('addForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await fetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          owner: document.getElementById('owner').value.trim(),
          url: document.getElementById('url').value.trim()
        })
      });
      document.getElementById('url').value = '';
      load();
    });
    async function delItem(id) {
      await fetch('/api/sites/' + id, { method: 'DELETE' });
      load();
    }
    load();
  </script>
</body>
</html>`;

function loadSites() {
  try {
    if (!fs.existsSync(DB_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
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
    saveSites(loadSites().filter((s) => s.id !== id));
    return sendJson(res, 200, { ok: true });
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(HTML_PAGE);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[REDDEFENDER SINGLE-FILE] Listening on 0.0.0.0:${PORT}`);
});
