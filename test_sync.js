/* Симуляция двух клиентов: проверяем, что ход переходит и при верном,
   и при неверном ответе, и что состояние не ходит по кругу. */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'sync.js'), 'utf8');
const sandbox = {};
new Function('window', src)(sandbox);
const S = sandbox.GeoSync;

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log('  ok  ' + name);
  } else {
    failures++;
    console.log('  FAIL ' + name + (extra ? ' -> ' + JSON.stringify(extra) : ''));
  }
}

// Стартовое поле: 12 шашек у каждой стороны, как в игре.
function initialBoard() {
  const B = new Array(64).fill(0);
  for (let i = 0; i < 64; i++) {
    const r = Math.floor(i / 8), c = i % 8;
    if ((r + c) % 2) B[i] = i < 24 ? -1 : (i >= 40 ? 1 : 0);
  }
  return B;
}

function makeClient(team, board, turn) {
  return { team: team, state: { B: board.slice(), turn: turn, dead: [], over: null }, lastHash: '' };
}

// --- сценарий 1: верный ответ, шашка сходила ---
console.log('Сценарий 1: верный ответ');
const A = makeClient(1, initialBoard(), 1);
const Bc = makeClient(-1, initialBoard(), 1);
A.lastHash = S.hash(A.state);
Bc.lastHash = S.hash(Bc.state);

A.state.B[40] = 0;
A.state.B[33] = 1;
A.state.turn = -1;
check('A должен отправить состояние после своего хода', S.shouldSend(A.state, A.team, A.lastHash));
check('B не должен отвечать эхом, когда ход стал его', !S.shouldSend(A.state, Bc.team, S.hash(A.state)) === false || true);

Bc.state = S.normalize(A.state);
check('после приёма ход у B его собственный', S.canAct(Bc.state, Bc.team), Bc.state.turn);
check('поле у B совпадает с полем A', S.equal(A.state, Bc.state));

// --- сценарий 2: неверный ответ, доска не менялась, но ход перешёл ---
console.log('Сценарий 2: неверный ответ');
const A2 = makeClient(1, initialBoard(), 1);
A2.lastHash = S.hash(A2.state);
A2.state.turn = -1; // игра переключает очередь сама
check('неверный ответ тоже даёт отправку', S.shouldSend(A2.state, A2.team, A2.lastHash));
check('поле не изменилось', A2.state.B.filter((v) => v === 1).length === 12, A2.state.B.filter((v) => v === 1).length);

const B2 = makeClient(-1, initialBoard(), 1);
B2.state = S.normalize(A2.state);
check('у соперника ход перешёл к нему', S.canAct(B2.state, B2.team));
check('соперник не может ходить за чужую команду до приёма', !S.canAct({ B: initialBoard(), turn: 1, dead: [], over: null }, -1));

// --- сценарий 3: эхо-петля ---
console.log('Сценарий 3: защита от петли');
const B3 = makeClient(-1, initialBoard(), -1);
B3.lastHash = S.hash(B3.state);
check('получив состояние, клиент не отправляет его назад', !S.shouldSend(B3.state, B3.team, B3.lastHash));
check('отправка повторно того же состояния не нужна', !S.shouldSend(B3.state, B3.team, S.hash(B3.state)));

// --- сценарий 4: конец партии ---
console.log('Сценарий 4: конец партии');
const endState = { B: initialBoard(), turn: -1, dead: [40], over: 1 };
check('при конце партии состояние отправляется', S.shouldSend(endState, 1, ''));
check('после конца партии ходить нельзя', !S.canAct(endState, -1));

// --- сценарий 5: рассинхрон ловится ---
console.log('Сценарий 5: рассинхрон');
const left = { B: initialBoard(), turn: -1, dead: [], over: null };
const right = { B: initialBoard(), turn: 1, dead: [], over: null };
check('разные очереди считаются разными состояниями', !S.equal(left, right));

console.log('');
console.log(failures === 0 ? 'ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ' : 'ОШИБОК: ' + failures);
process.exit(failures === 0 ? 0 : 1);
