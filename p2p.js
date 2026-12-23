/* P2P-слой для «Географических шашек».
   Синхронизируется не отдельный ход, а всё состояние партии:
   поле, очередь, снятые шашки и признак конца. Поэтому работает
   и правильный ответ, и неправильный, и новая партия. */
(function () {
  'use strict';

  var peer = null;
  var conn = null;
  var isHost = false;
  var myTeam = 1;
  var roomCode = '';
  var connected = false;
  var applyingRemote = false;
  var lastHash = '';
  var hooked = false;
  var tick = null;

  var el = {};

  function $(id) { return document.getElementById(id); }

  function say(text, kind) {
    if (!el.status) return;
    el.status.textContent = text || '';
    el.status.className = 'p2p-status' + (kind ? ' ' + kind : '');
  }

  function toast(text) {
    if (typeof window.showToast === 'function') {
      window.showToast(text);
    } else {
      say(text);
    }
  }

  function randomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function peerId(code) {
    return 'gcheck-v2-' + code;
  }

  function teamName(team) {
    try {
      if (typeof nameOf === 'function') return nameOf(team);
    } catch (e) {}
    return team === 1 ? 'Арктика' : 'Тропики';
  }

  /* ---------- состояние партии ---------- */

  function snapshot() {
    try {
      return {
        B: Array.prototype.slice.call(B),
        turn: turn,
        dead: Array.prototype.slice.call(dead),
        over: over
      };
    } catch (e) {
      return null;
    }
  }

  function hashOf(s) {
    if (!s) return '';
    return s.B.join(',') + '|' + s.turn + '|' + s.dead.join(',') + '|' + s.over;
  }

  function sendState(force) {
    if (!conn || !conn.open) return;
    var s = snapshot();
    if (!s) return;
    var h = hashOf(s);
    if (!force && h === lastHash) return;
    lastHash = h;
    try {
      conn.send({ t: 'state', s: s });
    } catch (e) {}
  }

  function applyState(s) {
    if (!s || !s.B || !s.B.length) return;
    applyingRemote = true;
    try {
      B = Array.prototype.slice.call(s.B);
      turn = s.turn;
      dead = Array.isArray(s.dead) ? s.dead.slice() : [];
      over = s.over;
      sel = -1;
      if (typeof refresh === 'function') refresh();
      if (typeof qScoreText === 'function') qScoreText();
    } catch (e) {
      console.error('P2P: не применить состояние', e);
    } finally {
      applyingRemote = false;
    }
    lastHash = hashOf(snapshot());
    updateBanner();
  }

  /* ---------- блокировка чужих ходов ---------- */

  function installHooks() {
    if (hooked) return;
    if (typeof askMove !== 'function') return;
    hooked = true;
    var originalAsk = askMove;
    askMove = function (m) {
      if (connected && !applyingRemote && typeof turn === 'number' && turn !== myTeam) {
        toast('Сейчас ход команды «' + teamName(turn) + '»');
        return;
      }
      return originalAsk(m);
    };
  }

  /* ---------- индикатор очереди ---------- */

  function updateBanner() {
    if (!el.banner) return;
    if (!connected) {
      el.banner.classList.add('p2p-hidden');
      return;
    }
    var mine = false;
    try {
      mine = (typeof turn === 'number') && (turn === myTeam);
    } catch (e) {}
    var overNow = false;
    try {
      overNow = (over !== null && over !== undefined);
    } catch (e) {}

    el.banner.classList.remove('p2p-hidden');
    if (overNow) {
      el.banner.textContent = 'ПАРТИЯ ОКОНЧЕНА';
      el.banner.className = 'p2p-banner p2p-over';
    } else if (mine) {
      el.banner.textContent = 'ТВОЙ ХОД · ' + teamName(myTeam);
      el.banner.className = 'p2p-banner p2p-mine';
    } else {
      el.banner.textContent = 'ХОД СОПЕРНИКА · ' + teamName(turn);
      el.banner.className = 'p2p-banner p2p-wait';
    }
  }

  /* ---------- соединение ---------- */

  function bind(connection) {
    conn = connection;
    conn.on('data', onData);
    conn.on('close', function () {
      connected = false;
      say('Соперник отключился. Создай комнату заново.', 'err');
      if (el.banner) el.banner.classList.add('p2p-hidden');
    });
    conn.on('error', function (e) {
      console.error('P2P: ошибка канала', e);
      say('Сбой канала связи', 'err');
    });
  }

  function onData(data) {
    if (!data || typeof data !== 'object') return;
    if (data.t === 'state') applyState(data.s);
  }

  function startMatch() {
    connected = true;
    if (el.lobby) el.lobby.classList.add('p2p-hidden');
    try {
      if (typeof chooseOpponent === 'function') chooseOpponent(false);
    } catch (e) {}
    try {
      var pb = $('playBtn');
      if (pb) pb.click();
    } catch (e) {}
    setTimeout(function () {
      installHooks();
      updateBanner();
      sendState(true);
      if (tick) clearInterval(tick);
      tick = setInterval(function () {
        if (!connected) return;
        updateBanner();
        if (applyingRemote) return;
        var s = snapshot();
        if (!s) return;
        if (hashOf(s) !== lastHash) sendState(false);
      }, 200);
    }, 700);
  }

  function createRoom() {
    var code = randomCode();
    roomCode = code;
    say('Создаю комнату…');
    if (el.code) el.code.textContent = '----';
    if (el.codeBox) el.codeBox.classList.remove('p2p-hidden');

    try {
      if (peer) peer.destroy();
    } catch (e) {}
    peer = new Peer(peerId(code), { debug: 0 });
    isHost = true;
    myTeam = 1;

    peer.on('open', function () {
      if (el.code) el.code.textContent = code;
      say('Комната ' + code + ' создана. Ждём соперника.', 'ok');
    });
    peer.on('error', function (e) {
      if (e && e.type === 'unavailable-id') {
        say('Код занят, пробую другой…');
        setTimeout(createRoom, 300);
      } else {
        say('Ошибка сети: ' + (e && e.type ? e.type : 'нет связи'), 'err');
      }
    });
    peer.on('connection', function (c) {
      bind(c);
      c.on('open', function () {
        say('Соперник подключился', 'ok');
        startMatch();
      });
    });
  }

  function joinRoom() {
    var code = (el.input && el.input.value || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) {
      say('Введи четыре цифры кода', 'err');
      return;
    }
    say('Подключаюсь к комнате ' + code + '…');
    try {
      if (peer) peer.destroy();
    } catch (e) {}
    peer = new Peer({ debug: 0 });
    isHost = false;
    myTeam = -1;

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
        say('Комната не найдена. Проверь код.', 'err');
      } else {
        say('Ошибка сети: ' + t, 'err');
      }
    });
  }

  function solo() {
    if (el.lobby) el.lobby.classList.add('p2p-hidden');
    try {
      if (typeof chooseOpponent === 'function') chooseOpponent(false);
    } catch (e) {}
    try {
      var pb = $('playBtn');
      if (pb) pb.click();
    } catch (e) {}
  }

  /* ---------- запуск ---------- */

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
