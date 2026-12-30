const {test} = require('node:test');
const assert = require('node:assert/strict');
const core = require('../www/engine.js');
const {GoEngine,COLS,BLACK,WHITE,chooseAIMove} = core;
const turning = require('../www/turning.js')(core);
const tutor = require('../www/tutor.js')(core,turning);

function position(text) {
  const game = new GoEngine(9);
  for (const [x,y] of text.split(' ')) assert.ok(game.play(9-Number(y),COLS.indexOf(x)).ok);
  return game;
}

test('角部缠斗后全盘大空仍未定型，五档白棋都会继续落子', () => {
  const game = position('D9 A9 D8 B9 C7 A8 B6 B8 A6 C8 B7');
  const estimate = game.estimateTerritory();
  assert.equal(estimate.map[6][6],0);
  assert.ok(Math.abs(estimate.diff) < 10);
  for (let level=1;level<=5;level++) {
    const move = chooseAIMove(game,level);
    assert.ok(!move.pass && game.isLegal(move.r,move.c).ok);
  }
  const plan = tutor.plan(game);
  assert.ok(!plan.moves[0].pass);
  assert.equal(plan.advice.edge,-estimate.diff);
  assert.ok(game.play(6,6).ok);
  assert.ok(Math.abs(estimate.diff-game.estimateTerritory().diff) < 10);
});

test('接在 A8 仍是自紧气，主讲解、路线风险和白棋反驳一致', () => {
  const game = position('A9 B8 C3 B9');
  const before = game.clone();
  const plan = tutor.plan(game,{r:1,c:0});
  assert.match(plan.why,/A7.*提/);
  assert.match(plan.advice.tip,/A7.*2 子/);
  assert.doesNotMatch(plan.advice.tip,/救出|脱险/);
  const row = plan.options[0];
  assert.equal(row.assessment.risk,2);
  assert.ok(row.replies.length >= 2);
  const reply = row.replies.find(({move})=>move.r===2 && move.c===0);
  assert.ok(reply);
  assert.deepEqual(before,game);
  game.play(1,0);
  assert.equal(game.play(reply.move.r,reply.move.c).captured.length,2);
});

test('每一条短线都能从同一初始局面走通，应手不会重复', () => {
  const game = position('C7 G7 C3 G3 F5 E7 C5 E3 D6 D7');
  const before = game.clone();
  for (const option of tutor.plan(game).options) {
    const seen = new Set();
    for (const {move,next,note,edge} of option.replies) {
      const copy = game.clone();
      assert.ok(copy.play(option.move.r,option.move.c).ok);
      for (const m of [move,next].filter(Boolean)) {
        assert.equal(copy.turn,m.color);
        assert.ok((m.pass ? copy.pass() : copy.play(m.r,m.c)).ok);
      }
      const key = move.pass ? -1 : move.r*32+move.c;
      assert.ok(!seen.has(key));
      seen.add(key);
      assert.ok(note && !/undefined|NaN/.test(note));
      if (edge !== null) assert.equal(edge,copy.estimateTerritory(false).diff);
    }
    assert.ok(seen.size >= 2);
  }
  assert.deepEqual(game,before);
});

test('空盘 D7 和 F7 的镜像路线推到终局比分一致', () => {
  function project(c) {
    const game = new GoEngine(9);
    const plan = tutor.plan(game,{r:2,c});
    const it = tutor.simulate(game,plan.moves);
    let part;
    while (!(part=it.next()).done) {}
    assert.ok(part.value.over);
    return part.value.score;
  }
  assert.deepEqual(project(3),project(5));
});

test('攻守偏好能改变接近的候选，均衡棋风兼容旧存档', () => {
  const game = position('C7 G7 C3 G3 F5 E7 C5');
  const moves = ['balanced','solid','attack'].map(style => chooseAIMove(game,5,style));
  assert.deepEqual(chooseAIMove(game,5),moves[0]);
  assert.equal(new Set(moves.map(m=>m.r*32+m.c)).size,3);
  for (const move of moves) assert.ok(game.isLegal(move.r,move.c).ok);
});

test('关键手最多选三处互不重叠的攻防，改走点在当时合法', () => {
  const game = new GoEngine(9);
  const moves = 'C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3 F8 D2 E2 F2 C2 E1 B3 B2 A3 A4 F6 A2 C1 D1 B1 A1 H8 H3 H6 G4 G2 G1 G5 H2 F4 H5 F5 D3 E9 H1 F9 B8'
    .split(' ').map(([x,y],i)=>({r:9-Number(y),c:COLS.indexOf(x),color:i%2?WHITE:BLACK}));
  for (const color of [BLACK,WHITE]) {
    const turns = turning.highlights(game,moves,color);
    assert.ok(turns.length>=2 && turns.length<=3);
    assert.deepEqual(turns[0],turning.review(game,moves,color));
    const steps = new Set();
    for (const turn of turns) {
      for (let i=turn.step; i<=turn.effectStep; i++) {
        assert.ok(!steps.has(i));
        steps.add(i);
      }
      const prior = game.clone();
      for (const m of moves.slice(0,turn.step-1)) assert.ok(prior.play(m.r,m.c).ok);
      if (turn.fix) assert.ok(prior.isLegal(turn.fix.r,turn.fix.c).ok);
    }
  }
  assert.equal(game.lastMove,null);
});
