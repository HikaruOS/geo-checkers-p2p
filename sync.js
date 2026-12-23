/* Чистая логика синхронизации партии: без DOM и без сети.
   Используется и в браузере (p2p.js), и в тестах (node test_sync.js). */
(function (root) {
  'use strict';

  function normalize(s) {
    if (!s || !s.B) return null;
    var B = Array.prototype.slice.call(s.B).map(function (v) { return v | 0; });
    var dead = Array.isArray(s.dead) ? s.dead.map(function (v) { return v | 0; }) : [];
    return {
      B: B,
      turn: (s.turn === 1 || s.turn === -1) ? s.turn : 1,
      dead: dead,
      over: (s.over === null || s.over === undefined) ? null : s.over
    };
  }

  function hash(s) {
    var n = normalize(s);
    if (!n) return '';
    return n.B.join(',') + '|' + n.turn + '|' + n.dead.join(',') + '|' + n.over;
  }

  /* Отправлять состояние должен только тот, кто закончил свой ход:
     тогда ответные сообщения не ходят по кругу. */
  function shouldSend(state, myTeam, lastHash) {
    var n = normalize(state);
    if (!n) return false;
    if (hash(n) === lastHash) return false;
    if (n.over !== null) return true;
    return n.turn !== myTeam;
  }

  function canAct(state, myTeam) {
    var n = normalize(state);
    if (!n) return false;
    if (n.over !== null) return false;
    return n.turn === myTeam;
  }

  /* Сравнение для проверки, что клиенты видят одинаковую партию. */
  function equal(a, b) {
    return hash(a) === hash(b);
  }

  function teamName(team) {
    return team === 1 ? 'Арктика' : 'Тропики';
  }

  root.GeoSync = {
    normalize: normalize,
    hash: hash,
    shouldSend: shouldSend,
    canAct: canAct,
    equal: equal,
    teamName: teamName
  };
})(typeof window !== 'undefined' ? window : globalThis);
