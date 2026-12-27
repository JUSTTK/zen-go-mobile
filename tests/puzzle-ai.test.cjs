const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const core = require('../www/engine.js');
const createPuzzleAI = require('../www/puzzle-ai.js');
const { BLACK, WHITE, GoEngine, coordStr } = core;
const ai = createPuzzleAI(core);
const window = {};
runInNewContext(readFileSync(join(__dirname,'..','www','puzzles.js'),'utf8'), {window});
const puzzles = window.ZEN_PUZZLES;
const point = ([x,y]) => [9-Number(y),'ABCDEFGHJ'.indexOf(x)];
const pos = ({r,c}) => coordStr(r,c,9);

function setup(item) {
  const game = new GoEngine();
  for (const [r,c] of item.black) game.board[r][c] = BLACK;
  for (const [r,c] of item.white) game.board[r][c] = WHITE;
  return game;
}

function choose(id,...moves) {
  const item = puzzles.find(p => p.id === 'p' + id);
  const game = setup(item);
  for (const m of moves) assert.ok(game.play(...point(m)).ok, m);
  const before = game.clone();
  const choice = game.turn === WHITE ? ai.reply(game,item) : ai.hint(game,item);
  assert.deepEqual(game,before, '分析不能修改真实棋局');
  if (!choice.pass) assert.ok(game.isLegal(choice.r,choice.c).ok);
  return choice;
}

test('脱离题解后按局部棋形回应，错过提子会让对方逃走，错过救棋会被提', () => {
  const escape = choose(1,'A9');
  assert.equal(pos(escape),'F5');
  assert.match(escape.note,/3 口气/);
  const captured = choose(17,'A9');
  assert.equal(pos(captured),'F5');
  assert.match(captured.note,/提掉 1 子/);
  assert.equal(pos(choose(41,'C6')),'E2');
  assert.equal(pos(choose(53,'J1')),'E5');
  assert.equal(pos(choose(62,'A9')),'D4');
  const next = choose(1,'A9','F5');
  assert.ok(['F4','F6','G5'].includes(pos(next)));
  assert.match(next.note,/2 口气/);
});

test('同一个要点能做眼也能破眼，先送后提和双活有专门解释', () => {
  const invade = choose(4,'A1');
  assert.equal(pos(invade),'E9');
  assert.match(invade.note,/难以.*两只眼/);
  const live = choose(5,'J9');
  assert.equal(pos(live),'C1');
  assert.match(live.note,/做眼/);
  const twoEyes = choose(4,'E9');
  assert.ok(twoEyes.pass);
  assert.match(twoEyes.note,/两只独立的眼/);
  assert.match(choose(4,'D9').note,/反提 9 子/);
  assert.match(choose(35).note,/反提 5 子/);
  assert.match(choose(12,'H2').note,/只剩一口气/);
  const shared = choose(61,'G7');
  assert.ok(shared.pass);
  assert.match(shared.note,/同样的两口气/);
  assert.equal(pos(choose(61,'D5')),'F5');
});

test('自由变化遵守劫禁，按对方是否应劫选择提回或兑现威胁', () => {
  assert.ok(['A2','B2'].includes(pos(choose(40,'E5'))));
  const take = choose(40,'E5','A2','B2');
  assert.equal(pos(take),'D5');
  assert.match(take.note,/劫/);
  const threat = choose(40,'E5','A2','A9');
  assert.equal(pos(threat),'B2');
  assert.match(threat.note,/提掉 2 子/);
});

test('所有题目的任意合法非预设首手均有解释和可执行的应手', () => {
  for (const item of puzzles) {
    const initial = setup(item);
    let replies = 0;
    for (let r=0;r<9;r++) for (let c=0;c<9;c++) {
      if (item.solutions.some(line => line[0][0] === r && line[0][1] === c)) continue;
      const game = initial.clone();
      if (!game.play(r,c).ok) continue;
      const note = ai.comment(initial,item,r,c);
      const move = ai.reply(game,item);
      for (const text of [note,move.note]) {
        assert.match(text,/。$/,item.id);
        assert.doesNotMatch(text,/答对|答错|undefined|NaN|Infinity/,item.id);
      }
      assert.equal(game.turn,WHITE);
      if (move.pass) assert.ok(game.pass().ok);
      else {
        assert.ok(game.play(move.r,move.c).ok,item.id + ' ' + coordStr(r,c,9));
        replies++;
      }
      assert.equal(game.turn,BLACK);
    }
    assert.ok(replies > 0,item.id);
  }
});
