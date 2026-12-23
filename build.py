import re, pathlib

SRC = pathlib.Path('/app/conversations/6a0a8f294ed513da2af8ca75/incoming/game.html')
OUT = pathlib.Path('/app/conversations/6a0a8f294ed513da2af8ca75/checkers-p2p/index.html')

CSS = """
/* ---------- P2P-лобби ---------- */
.p2p-hidden{display:none!important}
#p2pLobby{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;
  padding:16px;background:radial-gradient(900px 500px at 20% 0%,rgba(0,229,255,.16),transparent 60%),
  radial-gradient(800px 500px at 85% 100%,rgba(255,45,149,.14),transparent 60%),rgba(4,7,14,.96);
  font-family:'Segoe UI',Roboto,Arial,sans-serif;overflow-y:auto}
.p2p-card{width:100%;max-width:440px;margin:auto;padding:24px 22px;border-radius:20px;
  border:1px solid rgba(0,229,255,.22);background:linear-gradient(180deg,rgba(13,19,34,.98),rgba(6,9,17,.98));
  box-shadow:0 30px 80px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:12px;color:#d9e9f5}
.p2p-head{display:flex;align-items:center;gap:10px}
.p2p-head h2{margin:0;font-size:clamp(24px,7vw,32px);letter-spacing:.14em;color:#eafcff}
.p2p-tag{font-size:11px;font-weight:800;letter-spacing:.2em;padding:4px 8px;border-radius:6px;
  background:#00e5ff;color:#04121a}
.p2p-sub{margin:0 0 4px;font-size:13px;line-height:1.5;color:#7c93a8}
.p2p-btn{appearance:none;border:1px solid transparent;border-radius:12px;padding:14px 16px;font-size:13.5px;
  font-weight:800;letter-spacing:.08em;cursor:pointer;font-family:inherit;transition:transform .12s,box-shadow .18s,background .18s}
.p2p-btn:active{transform:translateY(1px)}
.p2p-btn:disabled{opacity:.45;cursor:default}
.p2p-primary{background:linear-gradient(135deg,#00e5ff,#57ffe0);color:#04121a;box-shadow:0 10px 30px rgba(0,229,255,.25)}
.p2p-ghost{background:rgba(255,255,255,.04);border-color:rgba(0,229,255,.2);color:#d9e9f5}
.p2p-small{padding:11px 12px;font-size:12px;letter-spacing:.05em}
.p2p-codebox{border:1px dashed rgba(0,229,255,.35);border-radius:16px;padding:14px;text-align:center;
  background:rgba(0,229,255,.05);display:flex;flex-direction:column;gap:8px}
.p2p-label{font-size:10.5px;letter-spacing:.2em;color:#7c93a8}
.p2p-code{font-size:clamp(32px,10vw,44px);font-weight:800;letter-spacing:.26em;color:#00e5ff;
  padding-left:.26em;text-shadow:0 0 28px rgba(0,229,255,.5)}
.p2p-divider{display:flex;align-items:center;gap:10px;color:#7c93a8;font-size:11.5px;letter-spacing:.16em}
.p2p-divider::before,.p2p-divider::after{content:"";flex:1;height:1px;background:rgba(0,229,255,.18)}
.p2p-row{display:flex;gap:10px}
.p2p-input{flex:1;min-width:0;padding:14px;border-radius:12px;border:1px solid rgba(0,229,255,.22);
  background:rgba(255,255,255,.04);color:#d9e9f5;font-size:20px;font-weight:700;letter-spacing:.22em;
  text-align:center;font-family:inherit}
.p2p-input:focus{outline:none;border-color:rgba(0,229,255,.6);box-shadow:0 0 0 3px rgba(0,229,255,.12)}
.p2p-status{min-height:16px;font-size:12.5px;color:#7c93a8;text-align:center;line-height:1.4}
.p2p-status.err{color:#ff2d95}
.p2p-status.ok{color:#00e5ff}
.p2p-banner{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99998;
  padding:8px 18px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:.16em;
  background:rgba(255,45,149,.16);border:1px solid rgba(255,45,149,.5);color:#ff9ec7;
  font-family:'Segoe UI',Roboto,Arial,sans-serif;backdrop-filter:blur(8px)}
.p2p-banner.wait{background:rgba(255,45,149,.16);border-color:rgba(255,45,149,.55);color:#ffb3d6}
.p2p-banner.over{background:rgba(255,196,0,.16);border-color:rgba(255,196,0,.55);color:#ffe08a}
.p2p-banner.mine{background:rgba(0,229,255,.16);border-color:rgba(0,229,255,.55);color:#9df3ff}
@media (max-width:420px){.p2p-card{padding:20px 16px;gap:10px}}
"""

HTML = """
<div id="p2pLobby">
  <div class="p2p-card">
    <div class="p2p-head"><h2>ШАШКИ</h2><span class="p2p-tag">P2P</span></div>
    <p class="p2p-sub">Два игрока на разных устройствах. Один создаёт игру и называет код, второй вводит его. Сервер посередине не хранит игру.</p>
    <button id="p2pCreate" class="p2p-btn p2p-primary">СОЗДАТЬ ИГРУ</button>
    <div id="p2pCodeBox" class="p2p-codebox p2p-hidden">
      <div class="p2p-label">КОД ДЛЯ СОПЕРНИКА</div>
      <div id="p2pCode">----</div>
      <button id="p2pCopy" class="p2p-btn p2p-ghost p2p-small">СКОПИРОВАТЬ КОД</button>
    </div>
    <div class="p2p-divider">или</div>
    <div class="p2p-row">
      <input id="p2pInput" class="p2p-input" inputmode="numeric" maxlength="4" placeholder="КОД" autocomplete="off">
      <button id="p2pJoin" class="p2p-btn p2p-primary">ВОЙТИ</button>
    </div>
    <div id="p2pStatus" class="p2p-status"></div>
    <button id="p2pSolo" class="p2p-btn p2p-ghost p2p-small">ИГРАТЬ ВДВОЁМ НА ОДНОМ ЭКРАНЕ</button>
  </div>
</div>
<div id="p2pBanner" class="p2p-banner p2p-hidden">ТВОЙ ХОД</div>
<script src="https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"></script>
<script src="sync.js"></script>
<script src="p2p.js"></script>
"""

html = SRC.read_text(encoding='utf-8', errors='ignore')

# 1. стили лобби в конец таблицы стилей
idx = html.rfind('</style>')
if idx == -1:
    raise SystemExit('не найден </style>')
html = html[:idx] + CSS + html[idx:]

# 2. разметка и скрипты перед </body>
idx = html.rfind('</body>')
if idx == -1:
    raise SystemExit('не найден </body>')
html = html[:idx] + HTML + html[idx:]

OUT.write_text(html, encoding='utf-8')
print('index.html собран:', round(len(html) / 1024 / 1024, 2), 'МБ')
print('лобби:', 'p2pLobby' in html, '| скрипт:', 'p2p.js' in html)
