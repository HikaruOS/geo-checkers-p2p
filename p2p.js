/* P2P-слой для «Географических шашек».
   Лобби с кодом комнаты, прямой канал между двумя устройствами,
   синхронизация ходов через штатные функции игры. */
(function () {
  'use strict';

  var el = {};
  var peer = null;
  var conn = null;
  var isHost = false;
  var myTeam = 1;
  var roomCode = '';
  var applyingRemote = false;
  var hooked = false;
  var codeTries = 0;

  function $(id) { return document.getElementById(id); }

  function say(text, kind) {
    if (!el.status) return;
    el.status.textContent = text || '';
    el.status.className = 'p2p-status' + (kind ? ' ' + kind : '');
  }

  function toast(text) {
    if (typeof window.showToast === 'function') window.showToast(text);
  }

  function randomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function peerId(code) { return 'gcheck-v1-' + code; }

  /* ---------- лобби ---------- */

  function showCode(code) {
    roomCode = code;
    el.code.textContent = code;
    el.codeBox.classList.remove('p2p-hidden');
    el.create.disabled = true;
    say('Комната создана. Ждём соперника.', 'ok');
  }

  function createGame() {
    say('Создаю комнату…');
    codeTries = 0;
    openHost(randomCode());
  }

  function openHost(code) {
    destroyPeer();
    isHost = true;
    myTeam = 1;
    var p = new Peer(peerId(code), { debug: 0 });
    peer = p;
    p.on('open', function () { showCode(code); });
    p.on('error', function (err) {
      var type = err && err.type;
      if (type === 'unavailable-id' && codeTries < 4) {
        codeTries++;
        openHost(randomCode());
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        say('Сервер связи недоступен. Проверь интернет.', 'err');
        el.create.disabled = false;
      } else {
        say('Не удалось создать комнату: ' + (type || 'ошибка'), 'err');
        el.create.disabled = false;
      }
    });
    p.on('connection', function (c) {
      conn = c;
      c.on('open', function () { startGame(); });
      c.on('data', onData);
      c.on('close', function () {
        toast('Соперник отключился');
        say('Соперник отключился', 'err');
      });
    });
  }

  function joinGame() {
    var code = (el.input.value || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) { say('Введи четыре цифры кода', 'err'); return; }
    say('Подключаюсь к комнате ' + code + '…');
    destroyPeer();
    isHost = false;
    myTeam = -1;
    var p = new Peer({ debug: 0 });
    peer = p;
    p.on('open', function () {
      var c = p.connect(peerId(code), { reliable: true });
      conn = c;
      c.on('open', function () { roomCode = code; startGame(); });
      c.on('data', onData);
      c.on('error', function () { say('Не удалось подключиться', 'err'); });
      c.on('close', function () { toast('Связь с соперником потеряна'); say('Связь потеряна', 'err'); });
      setTimeout(function () {
        if (!conn || !conn.open) say('Комната не отвечает. Проверь код.', 'err');
      }, 9000);
    });
    p.on('error', function (err) {
      var type = err && err.type;
      if (type === 'peer-unavailable') say('Комната ' + code + ' не найдена', 'err');
      else say('Ошибка связи: ' + (type || 'сеть'), 'err');
    });
  }

  function destroyPeer() {
    try { if (conn) conn.close(); } catch (e) {}
    try { if (peer) peer.destroy(); } catch (e) {}
    conn = null;
    peer = null;
  }

  /* ---------- запуск игры ---------- */

  function startGame() {
    el.lobby.classList.add('p2p-hidden');
    el.banner.classList.remove('p2p-hidden');
    say('');
    try {
      if (typeof chooseOpponent === 'function') chooseOpponent(false);
      var two = $('twoPlayers');
      if (two) two.setAttribute('aria-pressed', 'true');
    } catch (e) {}
    try {
      var play = $('playBtn');
      if (play) play.click();
    } catch (e) {}
    try { if (typeof init === 'function') init(); } catch (e) {}
    installHooks();
    updateBanner();
    toast(isHost ? 'Ты первый, ходи первым' : 'Ты второй, ждёшь хода');
  }

  function installHooks() {
    if (hooked) return;
    if (typeof play !== 'function' || typeof askMove !== 'function') {
      setTimeout(installHooks, 300);
      return;
    }
    hooked = true;

    var originalPlay = play;
    play = function (m) {
      if (!conn || !conn.open || applyingRemote) return originalPlay(m);
      if (typeof turn === 'number' && turn !== myTeam) {
        toast('Сейчас ход соперника');
        return;
      }
      originalPlay(m);
      send({ t: 'move', m: m });
      setTimeout(updateBanner, 60);
    };

    var originalAsk = askMove;
    askMove = function (m) {
      if (conn && conn.open && typeof turn === 'number' && turn !== myTeam) {
        toast('Сейчас ход соперника');
        return;
      }
      return originalAsk(m);
    };

    var again = $('winAgain');
    if (again) {
      again.addEventListener('click', function () {
        send({ t: 'restart' });
        setTimeout(updateBanner, 100);
      });
    }
  }

  function send(obj) {
    if (conn && conn.open) {
      try { conn.send(obj); } catch (e) {}
    }
  }

  function onData(data) {
    if (!data || typeof data !== 'object') return;
    if (data.t === 'move' && data.m) applyRemoteMove(data.m);
    if (data.t === 'restart') {
      try { if (typeof init === 'function') init(); } catch (e) {}
      toast('Соперник начал новый раунд');
      setTimeout(updateBanner, 100);
    }
  }

  function applyRemoteMove(m) {
    applyingRemote = true;
    try {
      if (typeof play === 'function') play(m);
      if (typeof refresh === 'function') refresh();
    } catch (e) {
      console.warn('remote move failed', e);
    }
    applyingRemote = false;
    setTimeout(updateBanner, 60);
  }

  function updateBanner() {
    if (!el.banner || el.banner.classList.contains('p2p-hidden')) return;
    var mine = false;
    try { mine = (typeof turn === 'number') && turn === myTeam; } catch (e) {}
    el.banner.textContent = mine ? 'ТВОЙ ХОД' : 'ХОД СОПЕРНИКА';
    el.banner.className = 'p2p-banner' + (mine ? ' mine' : '');
  }

  /* ---------- инициализация ---------- */

  function boot() {
    el.lobby = $('p2pLobby');
    el.status = $('p2pStatus');
    el.code = $('p2pCode');
    el.codeBox = $('p2pCodeBox');
    el.input = $('p2pInput');
    el.create = $('p2pCreate');
    el.join = $('p2pJoin');
    el.copy = $('p2pCopy');
    el.solo = $('p2pSolo');
    el.banner = $('p2pBanner');
    if (!el.lobby) return;

    if (typeof Peer === 'undefined') {
      say('Не загрузилась библиотека связи. Обнови страницу.', 'err');
      el.create.disabled = true;
      el.join.disabled = true;
      return;
    }

    el.create.addEventListener('click', createGame);
    el.join.addEventListener('click', joinGame);
    el.input.addEventListener('input', function () {
      el.input.value = el.input.value.replace(/\D/g, '').slice(0, 4);
    });
    el.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') joinGame();
    });
    el.copy.addEventListener('click', function () {
      var text = roomCode;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () {
        say('Код скопирован', 'ok');
      }, function () { say('Код: ' + text, 'ok'); });
      else say('Код: ' + text, 'ok');
    });
    el.solo.addEventListener('click', function () {
      el.lobby.classList.add('p2p-hidden');
      try { var p = $('playBtn'); if (p) p.click(); } catch (e) {}
    });

    setInterval(updateBanner, 700);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
