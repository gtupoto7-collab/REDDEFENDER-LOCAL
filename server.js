const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'sites.json');
const DEFAULT_PORTS = [80, 443, 8080];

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
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch {}
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function checkTcpPort(host, port, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let done = false;

    const finish = (open) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ port, open, ms: Date.now() - start });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function checkHttpHealth(targetUrl, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      return resolve({ ok: false, statusCode: 0, latencyMs: 0, ssl: false, note: 'Nevaliden URL' });
    }

    const isHttps = parsed.protocol === 'https:';
    const client = isHttps ? https : http;

    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: (parsed.pathname || '/') + (parsed.search || ''),
        method: 'GET',
        timeout: timeoutMs,
        headers: { 'User-Agent': 'REDDEFENDER-LiveGuard/1.0' }
      },
      (res) => {
        const latencyMs = Date.now() - start;
        const ssl = Boolean(isHttps && res.socket && res.socket.authorized);
        const code = res.statusCode || 0;
        res.resume();
        resolve({
          ok: code >= 200 && code < 500,
          statusCode: code,
          latencyMs,
          ssl,
          note: code >= 200 && code < 400 ? 'Aktivna vruzka i zashtita' : `HTTP ${code}`
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, ssl: false, note: 'Timeout' });
    });

    req.on('error', (err) => {
      resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start, ssl: false, note: err.message });
    });

    req.end();
  });
}

async function inspectSite(site) {
  let host = '';
  try {
    host = new URL(site.url).hostname;
  } catch {
    host = site.url;
  }

  const portsToScan = Array.isArray(site.ports) && site.ports.length ? site.ports : DEFAULT_PORTS;
  const [httpInfo, portResults] = await Promise.all([
    checkHttpHealth(site.url),
    Promise.all(portsToScan.map((p) => checkTcpPort(host, p)))
  ]);

  const openPorts = portResults.filter((r) => r.open).map((r) => r.port);

  return {
    ...site,
    host,
    ports: portsToScan,
    openPorts,
    portResults,
    online: httpInfo.ok || openPorts.length > 0,
    httpCode: httpInfo.statusCode,
    latencyMs: httpInfo.latencyMs,
    ssl: httpInfo.ssl,
    statusText: httpInfo.ok || openPorts.length > 0 ? 'PROTECTED & ONLINE' : 'ALERT / CHECK',
    note: httpInfo.note,
    lastCheck: new Date().toLocaleString('bg-BG')
  };
}

async function scanAllSites() {
  const current = loadSites();
  if (!current.length) return [];
  const updated = [];
  for (const item of current) {
    updated.push(await inspectSite(item));
  }
  saveSites(updated);
  return updated;
}

// Keep-alive vutreshen ping za tozi sayt
function selfKeepAlive() {
  const selfUrl = process.env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${PORT}/api/health`;
  const target = selfUrl.endsWith('/api/health') ? selfUrl : `${selfUrl.replace(/\/$/, '')}/api/health`;
  const client = target.startsWith('https://') ? https : http;
  client.get(target, (res) => {
    res.resume();
  }).on('error', () => {});
}

setInterval(scanAllSites, 45 * 1000);
setInterval(selfKeepAlive, 4 * 60 * 1000);

const HTML_PAGE = `<!DOCTYPE html>
<html lang="bg">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>REDDEFENDER | Jiv Monitoring i Proverka na Portove</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #07070b;
      color: #f4f5f9;
      font-family: 'Segoe UI', Roboto, Arial, sans-serif;
      background-image: radial-gradient(circle at 50% 0%, rgba(255,30,56,0.2), transparent 60%);
    }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 32px 20px; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
    h1 { font-size: 2.1rem; margin: 0; }
    h1 span { color: #ff1e38; }
    .shield-banner {
      background: rgba(0, 230, 118, 0.08);
      border: 1px solid #00e676;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 20px;
    }
    .shield-banner strong { color: #00e676; display: block; margin-bottom: 4px; font-size: 1rem; }
    .shield-banner p { margin: 0; color: #d6d8e5; font-size: 0.92rem; line-height: 1.5; }
    .box {
      background: #0f1018;
      border: 1px solid #242636;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 18px;
    }
    form { display: flex; gap: 10px; flex-wrap: wrap; }
    input {
      flex: 1;
      min-width: 170px;
      background: #07070b;
      border: 1px solid #2b2e42;
      color: #fff;
      padding: 11px 14px;
      border-radius: 8px;
      font-size: 0.95rem;
    }
    button {
      background: #ff1e38;
      color: #fff;
      border: none;
      padding: 11px 18px;
      border-radius: 8px;
      font-weight: 800;
      cursor: pointer;
    }
    button:hover { background: #d91229; }
    .btn-sec { background: #1b1e2d; border: 1px solid #2f3349; }
    .btn-sec:hover { background: #25293d; }
    .site-card {
      border: 1px solid #202334;
      background: #0b0c12;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .site-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .badge-ok {
      color: #00e676;
      border: 1px solid #00e676;
      background: rgba(0,230,118,0.1);
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 800;
    }
    .badge-warn {
      color: #ffcc00;
      border: 1px solid #ffcc00;
      background: rgba(255,204,0,0.1);
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 800;
    }
    .ports-row { margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap; }
    .port-chip {
      font-size: 0.78rem;
      padding: 4px 9px;
      border-radius: 6px;
      font-weight: 700;
      border: 1px solid #2a2e42;
    }
    .p-open { color: #00e676; border-color: #00e676; background: rgba(0,230,118,0.08); }
    .p-closed { color: #9c9eb0; background: #12141e; }
    .meta { margin-top: 8px; font-size: 0.82rem; color: #9c9eb0; }
    a { color: #ff5468; text-decoration: none; font-weight: 700; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1>🛡️ RED<span>DEFENDER</span> LIVE</h1>
        <div style="color:#9c9eb0; font-size:0.9rem;">RED SOFTWARE TEAM LTD · Jiv monitoring, portove i zashtita</div>
      </div>
      <button class="btn-sec" onclick="scanNow()">🔄 Skener na portove i status sega</button>
    </div>

    <div class="shield-banner">
      <strong>✅ SISTEMATA E ZASHTITENA I AKTIVNA</strong>
      <p>
        REDDEFENDER sledi dostupnostta na dobavenite saytove, vremeto za otgovor (ms), HTTPS/SSL vruzka i TCP portove v realno vreme,
        kato poddurzha aktivna zashtita i regim na nablyudenie bez prekusvane.
      </p>
    </div>

    <div class="box">
      <form id="addForm">
        <input type="text" id="owner" placeholder="Ime / Firma" required />
        <input type="text" id="url" placeholder="Link na sayta (https://...)" required />
        <input type="text" id="ports" placeholder="Portove (po podrazbirane: 80, 443, 8080)" />
        <button type="submit">+ Dobavi i proveri</button>
      </form>
    </div>

    <div class="box" id="list">Zarejdane na jivite danni...</div>
  </div>

  <script>
    const list = document.getElementById('list');

    function parsePorts(raw) {
      const nums = String(raw || '')
        .split(/[,\s]+/)
        .map(x => Number(x.trim()))
        .filter(n => Number.isInteger(n) && n >= 1 && n <= 65535);
      return nums.length ? [...new Set(nums)].slice(0, 12) : [80, 443, 8080];
    }

    function renderSites(sites) {
      if (!sites || !sites.length) {
        list.innerHTML = '<span style="color:#9c9eb0;">Nyama dobaveni saytove oshte. Dobavi link gore, za da zapochne jiviyat monitoring i proverka na portove.</span>';
        return;
      }

      list.innerHTML = sites.map(s => {
        const badgeClass = s.online ? 'badge-ok' : 'badge-warn';
        const pChips = (s.portResults || []).map(pr =>
          '<span class="port-chip ' + (pr.open ? 'p-open' : 'p-closed') + '">Port ' + pr.port + ': ' + (pr.open ? 'OPEN (' + pr.ms + 'ms)' : 'CLOSED') + '</span>'
        ).join('');

        return '<div class="site-card">' +
          '<div class="site-head">' +
            '<div><strong>' + s.owner + '</strong> · <a href="' + s.url + '" target="_blank" rel="noopener">' + s.url + '</a></div>' +
            '<span class="' + badgeClass + '">' + (s.statusText || 'PROTECTED') + '</span>' +
          '</div>' +
          '<div class="ports-row">' + pChips + '</div>' +
          '<div class="meta">HTTP: ' + (s.httpCode || '-') + ' | Ping: ' + (s.latencyMs || 0) + ' ms | SSL: ' + (s.ssl ? 'DA' : 'PROVERKA') + ' | Status: ' + (s.note || 'Aktivno') + ' | Posledna proverka: ' + (s.lastCheck || '-') + '</div>' +
          '<div style="margin-top:10px; display:flex; gap:8px;">' +
            '<button class="btn-sec" style="padding:6px 12px; font-size:0.8rem;" onclick="recheckOne(' + s.id + ')">Proveri portove</button>' +
            '<button class="btn-sec" style="padding:6px 12px; font-size:0.8rem;" onclick="delItem(' + s.id + ')">Mahni</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    async function load() {
      const r = await fetch('/api/sites');
      const d = await r.json();
      renderSites(d.sites || []);
    }

    async function scanNow() {
      const r = await fetch('/api/scan', { method: 'POST' });
      const d = await r.json();
      renderSites(d.sites || []);
    }

    async function recheckOne(id) {
      const r = await fetch('/api/sites/' + id + '/check', { method: 'POST' });
      const d = await r.json();
      renderSites(d.sites || []);
    }

    document.getElementById('addForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const owner = document.getElementById('owner').value.trim();
      const url = document.getElementById('url').value.trim();
      const ports = parsePorts(document.getElementById('ports').value);
      await fetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, url, ports })
      });
      document.getElementById('url').value = '';
      await load();
    });

    async function delItem(id) {
      await fetch('/api/sites/' + id, { method: 'DELETE' });
      await load();
    }

    load();
    setInterval(load, 15000);
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      protected: true,
      service: 'REDDEFENDER-LIVE',
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
  }

  if (urlPath === '/api/sites' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, sites: loadSites() });
  }

  if (urlPath === '/api/scan' && req.method === 'POST') {
    const sites = await scanAllSites();
    return sendJson(res, 200, { ok: true, sites });
  }

  if (urlPath === '/api/sites' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body || '{}');
        const owner = String(data.owner || 'Klient').trim() || 'Klient';
        let siteUrl = String(data.url || '').trim();
        if (!siteUrl) return sendJson(res, 400, { ok: false, error: 'Vuvedi link.' });
        if (!/^https?:\/\//i.test(siteUrl)) siteUrl = 'https://' + siteUrl;

        const rawPorts = Array.isArray(data.ports) ? data.ports : [];
        const ports = rawPorts
          .map((p) => Number(p))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535);

        const baseItem = {
          id: Date.now(),
          owner,
          url: siteUrl,
          ports: ports.length ? [...new Set(ports)].slice(0, 12) : DEFAULT_PORTS,
          addedAt: new Date().toLocaleString('bg-BG')
        };

        const checked = await inspectSite(baseItem);
        const sites = loadSites();
        sites.unshift(checked);
        saveSites(sites);
        return sendJson(res, 200, { ok: true, site: checked, sites });
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Nevalidni danni.' });
      }
    });
    return;
  }

  const checkMatch = urlPath.match(/^\/api\/sites\/(\d+)\/check$/);
  if (checkMatch && req.method === 'POST') {
    const id = Number(checkMatch[1]);
    const sites = loadSites();
    const idx = sites.findIndex((s) => s.id === id);
    if (idx !== -1) {
      sites[idx] = await inspectSite(sites[idx]);
      saveSites(sites);
    }
    return sendJson(res, 200, { ok: true, sites });
  }

  if (urlPath.startsWith('/api/sites/') && req.method === 'DELETE') {
    const id = Number(urlPath.split('/').pop());
    const sites = loadSites().filter((s) => s.id !== id);
    saveSites(sites);
    return sendJson(res, 200, { ok: true, sites });
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(HTML_PAGE);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[REDDEFENDER LIVE] Listening on 0.0.0.0:${PORT}`);
  selfKeepAlive();
  scanAllSites().catch(() => {});
});
