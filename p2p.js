/* P2P-слой для «Географических шашек».
   Синхронизируется всё состояние партии (поле, очередь, снятые шашки, конец),
   поэтому работает и верный ответ, и неверный, и новая партия.
   Отправляет только тот, кто закончил ход, поэтому сообщения не ходят по кругу. */
(function () {
  'use strict';

  var S = window.GeoSync;

  var peer = null;
  var conn = null;
  var myTeam = 1;
  var roomCode = '';
  var connected = false;
  var applyingRemote = false;
  var lastHash = '';
  var hooked = false;
  var poll = null;
  var beat = null;
  var lastPong = 0;
  var el = {};

  function $(id) { return document.getElementById(id); }

  function say(text, kind) {
    if (!el.status) return;
    el.status.textContent = text || '';
    el.status.className = 'p2p-status' + (kind ? ' ' + kind : '');
  }

  function toast(text) {
    if (typeof window.showToast === 'function') {
      try { window.showToast(text); return; } catch (e) {}
    }
    say(text);
  }

  function randomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function peerId(code) {
    return 'gcheck-v3-' + code;
  }

  /* ---------- состояние ---------- */

  function snapshot() {
    try {
      return S.normalize({ B: B, turn: turn, dead: dead, over: over });
    } catch (e) {
      return null;
    }
  }

  function sendState(force) {
    if (!conn || !conn.open) return;
    var s = snapshot();
    if (!s) return;
    var h = S.hash(s);
    if (!force && !S.shouldSend(s, myTeam, lastHash)) return;
    lastHash = h;
    try {
      conn.send({ t: 'state', s: s });
    } catch (e) {}
  }

  function applyState(raw) {
    var s = S.normalize(raw);
    if (!s) return;
    applyingRemote = true;
    try {
      B = s.B.slice();
      turn = s.turn;
      dead = s.dead.slice();
      over = s.over;
      sel = -1;
      if (typeof refresh === 'function') refresh();
      if (typeof qScoreText === 'function') qScoreText();
    } catch (e) {
      console.error('P2P: не применить состояние', e);
    } finally {
      applyingRemote = false;
    }
    lastHash = S.hash(s);
    updateBanner();
  }

  /* ---------- запрет чужого хода ---------- */

  function installHooks() {
    if (hooked) return;
    if (typeof askMove !== 'function') return;
    hooked = true;
    var originalAsk = askMove;
    askMove = function (m) {
      if (connected && !applyingRemote) {
        var s = snapshot();
        if (s && !S.canAct(s, myTeam)) {
          toast('Сейчас ход команды «' + S.teamName(s.turn) + '»');
          return;
        }
      }
      return originalAsk(m);
    };
  }

  /* ---------- индикатор ---------- */

  function updateBanner() {
    if (!el.banner) return;
    if (!connected) {
      el.banner.classList.add('p2p-hidden');
      return;
    }
    var s = snapshot();
    el.banner.classList.remove('p2p-hidden');
    if (!s) {
      el.banner.className = 'p2p-banner p2p-wait';
      el.banner.textContent = 'СИНХРОНИЗАЦИЯ…';
      return;
    }
    if (s.over !== null) {
      el.banner.className = 'p2p-banner p2p-over';
      el.banner.textContent = 'ПАРТИЯ ОКОНЧЕНА';
    } else if (s.turn === myTeam) {
      el.banner.className = 'p2p-banner p2p-mine';
      el.banner.textContent = 'ТВОЙ ХОД · ' + S.teamName(myTeam);
    } else {
      el.banner.className = 'p2p-banner p2p-wait';
      el.banner.textContent = 'ХОД СОПЕРНИКА · ' + S.teamName(s.turn);
    }
  }

  /* ---------- связь ---------- */

  function bind(connection) {
    conn = connection;

    conn.on('data', function (data) {
      if (!data || typeof data !== 'object') return;
      if (data.t === 'state') applyState(data.s);
      else if (data.t === 'ping') { try { conn.send({ t: 'pong' }); } catch (e) {} }
      else if (data.t === 'pong') lastPong = Date.now();
      else if (data.t === 'sync') sendState(true);
    });

    conn.on('close', function () {
      connected = false;
      if (poll) { clearInterval(poll); poll = null; }
      if (beat) { clearInterval(beat); beat = null; }
      if (el.banner) el.banner.classList.add('p2p-hidden');
      say('Соперник отключился. Создай комнату заново.', 'err');
    });

    conn.on('error', function (e) {
      console.error('P2P: ошибка канала', e);
      say('Сбой канала связи', 'err');
    });
  }

  function startMatch() {
    connected = true;
    lastPong = Date.now();
    if (el.lobby) el.lobby.classList.add('p2p-hidden');

    try { if (typeof chooseOpponent === 'function') chooseOpponent(false); } catch (e) {}
    try { var pb = $('playBtn'); if (pb) pb.click(); } catch (e) {}

    setTimeout(function () {
      installHooks();
      updateBanner();
      sendState(true);

      if (poll) clearInterval(poll);
      poll = setInterval(function () {
        if (!connected || applyingRemote) return;
        updateBanner();
        sendState(false);
      }, 200);

      if (beat) clearInterval(beat);
      beat = setInterval(function () {
        if (!conn || !conn.open) return;
        try { conn.send({ t: 'ping' }); } catch (e) {}
        if (Date.now() - lastPong > 15000) {
          say('Связь пропала, ход не дойдёт. Пересоздай комнату.', 'err');
        }
      }, 3000);
    }, 700);
  }

  function createRoom() {
    var code = randomCode();
    roomCode = code;
    myTeam = 1;
    say('Создаю комнату…');
    if (el.code) el.code.textContent = '----';
    if (el.codeBox) el.codeBox.classList.remove('p2p-hidden');

    try { if (peer) peer.destroy(); } catch (e) {}
    peer = new Peer(peerId(code), { debug: 0 });

    peer.on('open', function () {
      if (el.code) el.code.textContent = code;
      say('Комната ' + code + ' создана. Ждём соперника.', 'ok');
    });

    peer.on('error', function (e) {
      var t = e && e.type ? e.type : 'нет связи';
      if (t === 'unavailable-id') {
        say('Код занят, беру другой…');
        setTimeout(createRoom, 300);
      } else {
        say('Ошибка сети: ' + t, 'err');
      }
    });

    peer.on('connection', function (c) {
      bind(c);
      c.on('open', function () {
        say('Соперник подключился, игра началась', 'ok');
        startMatch();
      });
    });
  }

  function joinRoom() {
    var code = ((el.input && el.input.value) || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) {
      say('Введи четыре цифры кода', 'err');
      return;
    }
    myTeam = -1;
    say('Подключаюсь к комнате ' + code + '…');

    try { if (peer) peer.destroy(); } catch (e) {}
    peer = new Peer({ debug: 0 });

    peer.on('open', function () {
      var c = peer.connect(peerId(code), { reliable: true });
      bind(c);
      c.on('open', function () {
        say('Подключено к комнате ' + code, 'ok');
        startMatch();
      });
    });

    peer.on('error', function (e) {
      var t = e && e.type ? e.type : 'нет связи';
      if (t === 'peer-unavailable') {
        say('Комната не найдена. Проверь код и попроси создать заново.', 'err');
      } else {
        say('Ошибка сети: ' + t, 'err');
      }
    });
  }

  function solo() {
    if (el.lobby) el.lobby.classList.add('p2p-hidden');
    try { if (typeof chooseOpponent === 'function') chooseOpponent(false); } catch (e) {}
    try { var pb = $('playBtn'); if (pb) pb.click(); } catch (e) {}
  }

  function init() {
    el.lobby = $('p2pLobby');
    el.code = $('p2pCode');
    el.codeBox = $('p2pCodeBox');
    el.input = $('p2pInput');
    el.status = $('p2pStatus');
    el.banner = $('p2pBanner');

    var c = $('p2pCreate');
    if (c) c.onclick = createRoom;

    var j = $('p2pJoin');
    if (j) j.onclick = joinRoom;

    var s = $('p2pSolo');
    if (s) s.onclick = solo;

    var cp = $('p2pCopy');
    if (cp) cp.onclick = function () {
      var code = (el.code && el.code.textContent) || '';
      if (!code || code === '----') return;
      try {
        navigator.clipboard.writeText(code);
        say('Код ' + code + ' скопирован', 'ok');
      } catch (e) {
        say('Код: ' + code, 'ok');
      }
    };

    if (el.input) {
      el.input.addEventListener('input', function () {
        el.input.value = el.input.value.replace(/\D/g, '').slice(0, 4);
      });
      el.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') joinRoom();
      });
    }

    var pb = $('playBtn');
    if (pb) pb.addEventListener('click', function () {
      if (el.lobby) el.lobby.classList.add('p2p-hidden');
      setTimeout(installHooks, 300);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
