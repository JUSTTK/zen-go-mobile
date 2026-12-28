const {test} = require('node:test');
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');
const core = require('../www/engine.js');
const createTurning = require('../www/turning.js');
const {review} = createTurning(core);
const {BLACK,WHITE,GoEngine,COLS} = core;

function record(text) {
  return text.split(' ').map(([x,y],i) => ({r:9-Number(y),c:COLS.indexOf(x),color:i%2 ? WHITE : BLACK}));
}

function atari(color) {
  const game = new GoEngine(9);
  game.turn = color;
  game.board[4][4] = color;
  game.board[4][3] = game.board[3][4] = game.board[5][4] = 3-color;
  return game;
}

test('以双方各自视角说明同一次提子，能在被吃前给出落子和气数', () => {
  for (const color of [BLACK,WHITE]) {
    const game = atari(color), before = game.clone();
    const moves = [{r:0,c:0,color},{r:4,c:5,color:3-color}];
    const loss = review(game,moves,color);
    assert.equal(loss.kind,'loss');
    assert.equal(loss.step,1);
    assert.equal(loss.effectStep,2);
    assert.deepEqual(loss.move,moves[0]);
    assert.match(loss.detail,/A9.*F5.*提掉 1 子/);
    assert.deepEqual(loss.fix,{r:4,c:5,color});
    assert.match(loss.fixText,/F5.*E5.*1 口气.*3 口气/);
    const gain = review(game,moves,3-color);
    assert.equal(gain.step,2);
    assert.equal(gain.kind,'gain');
    assert.equal(gain.fix,null);
    assert.deepEqual(game,before);
    assert.ok(game.play(loss.fix.r,loss.fix.c).ok);
    assert.equal(game.getGroup(4,4).liberties.size,3);
  }
});

test('最后一气已救不出时，回溯到原本有机会补强的那一手', () => {
  const game = new GoEngine(9);
  const moves = record('C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3 F8 D2 E2 F2 C2 E1');
  const saved = structuredClone(moves);
  const result = review(game,moves,WHITE);
  assert.equal(result.kind,'loss');
  assert.equal(result.step,20);
  assert.equal(result.effectStep,25);
  assert.deepEqual(result.move,moves[result.step-1]);
  assert.match(result.detail,/F8.*E1.*3 子.*估算.*领先.*落后/);
  assert.deepEqual(moves,saved);
  for (const m of moves.slice(0,result.step-1)) assert.ok(game.play(m.r,m.c).ok);
  const {r,c,color} = result.fix;
  assert.equal(game.turn,color);
  assert.equal(game.getGroup(6,4).liberties.size,2);
  assert.ok(game.play(r,c).ok);
  assert.equal(game.getGroup(6,4).liberties.size,3);
});

test('反超后的连续停手不覆盖真正的转折，黑白双方的领先叙述互相对应', () => {
  const game = new GoEngine(9);
  const moves = record('C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3 F8 D2 E2 F2 C2 E1 F6');
  const gain = review(game,moves,BLACK);
  assert.equal(gain.kind,'gain');
  assert.equal(gain.step,25);
  assert.equal(gain.title,'从落后到领先');
  assert.match(gain.detail,/E1.*3 子.*估算.*落后.*领先/);
  assert.equal(gain.fix,null);
  moves.push({pass:true,color:BLACK},{pass:true,color:WHITE});
  assert.deepEqual(review(game,moves,BLACK),gain);
  const loss = review(game,moves,WHITE);
  assert.equal(loss.kind,'loss');
  assert.equal(loss.title,'领先被反超');
  assert.match(loss.detail,/估算.*领先.*落后/);
});

test('开局波动、连续停手、无效变化不产生转折，补救手遵守劫禁', () => {
  const game = new GoEngine(9);
  assert.equal(review(game,[],BLACK),null);
  assert.equal(review(game,record('C7 G7 C3 G3 F5 E7'),WHITE),null);
  assert.equal(review(game,record('C7 C7'),BLACK),null);
  assert.equal(review(game,[{color:WHITE,r:0,c:0}],WHITE),null);
  const ko = atari(BLACK);
  ko.ko = {r:4,c:5};
  const event = review(ko,[{pass:true},{r:4,c:5}],BLACK);
  assert.equal(event.fix,null);
  assert.match(event.detail,/停了一手/);
  assert.equal(ko.ko.c,5);
  const start = record('C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3');
  for (const m of start) assert.ok(game.play(m.r,m.c).ok);
  assert.equal(review(game,[{pass:true},{pass:true}],WHITE),null);
});

test('分析工厂可独立注入离线线程，按输入片段从第 1 手计数', () => {
  const standalone = runInNewContext('(' + createTurning.toString() + ')')(core);
  const game = atari(WHITE);
  const result = standalone.review(game,[{pass:true},{r:4,c:5}],WHITE);
  assert.equal(result.step,1);
  assert.equal(result.fix.color,WHITE);
  assert.match(result.fixText,/F5/);
});
