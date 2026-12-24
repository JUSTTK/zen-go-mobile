const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const page = readFileSync(join(__dirname, '..', 'www', 'index.html'), 'utf8');
const rules = page.slice(page.indexOf('class GoEngine'), page.indexOf('class GoBoardRenderer'));
const { GoEngine, evaluateMoveCandidate, getTopRecommendations, chooseAIMove, buildTeachingExplanation } =
  runInNewContext(rules + '\n({GoEngine,evaluateMoveCandidate,getTopRecommendations,chooseAIMove,buildTeachingExplanation})',
    { EMPTY: 0, BLACK: 1, WHITE: 2, COLS: 'ABCDEFGHJKLMNOPQRST' });

function setup(black, white) {
  const game = new GoEngine();
  for (const [r, c] of black) game.board[r][c] = 1;
  for (const [r, c] of white) game.board[r][c] = 2;
  return game;
}
function tip(game, r, c, mode, preview) {
  return buildTeachingExplanation(evaluateMoveCandidate(game, r, c), game.turn, game.size, mode, preview);
}

test('开局优先空角，区分角星、边星与天元，首子不占整盘', () => {
  for (const size of [9, 13, 19]) {
    const game = new GoEngine(size);
    const center = (size - 1) / 2;
    assert.equal(game.estimateTerritory().winRateB, 50);
    const choices = getTopRecommendations(game, 1, 4);
    assert.equal(choices.length, 4);
    for (const choice of choices) assert.match(tip(game, choice.r, choice.c).tag, /角上星位/);
    assert.match(tip(game, center, center).tag, /天元/);
    assert.match(tip(game, 0, 0).tag, /第一路/);
    if (size === 19) assert.match(tip(game, 3, 9).tag, /第四路/);
    game.play(choices[0].r, choices[0].c);
    const est = game.estimateTerritory();
    assert.ok(est.bScore < 9);
    assert.equal(est.map[center][center], 0);
    assert.ok(Math.abs(est.winRateB - 50) < 5);
    assert.match(tip(game, center, center, 'beginner', true).text, /白棋下在这里/);
    assert.equal(tip(game, center, center, 'silent'), null);
  }
});

test('同一块棋从两边接触只计一次，能区分双打吃与救棋', () => {
  const rescue = setup([[0,0],[0,1],[1,0]], [[0,2],[2,0]]);
  const move = evaluateMoveCandidate(rescue, 1, 1);
  assert.equal(move.saved, 3);
  assert.equal(move.friendlyChains, 1);
  assert.match(tip(rescue, 1, 1).text, /救出.*3 子.*2 口气/);
  const attack = setup([[2,4],[3,5],[4,6]], [[3,4],[4,5]]);
  assert.match(tip(attack, 4, 4).tag, /双打吃/);
  assert.match(tip(attack, 4, 4).text, /D6.*F4/);
  assert.match(tip(attack, 4, 4, 'advanced').text, /双打吃/);
});

test('解说会随空角数量变化，四角都有棋后指向边上', () => {
  const game = new GoEngine(9);
  assert.match(tip(game, 2, 2).text, /左上角.*三个角/);
  game.play(2, 2);
  assert.match(tip(game, 2, 6).text, /右上角.*C3.*G3/);
  game.play(2, 6);
  assert.match(tip(game, 6, 2).text, /左下角.*G3/);
  game.play(6, 2);
  assert.match(tip(game, 6, 6).text, /右下角.*沿边/);
});

test('实战提示与直三、曲三的攻防专题一致', () => {
  const window = {};
  runInNewContext(readFileSync(join(__dirname, '..', 'www', 'puzzles.js'), 'utf8'), { window });
  for (const [id, tag] of [['p4', '直三做活'], ['p5', '直三破眼'], ['p6', '曲三做活'], ['p21', '曲三破眼']]) {
    const puzzle = window.ZEN_PUZZLES.find(p => p.id === id);
    const game = setup(puzzle.black, puzzle.white);
    const [r,c] = puzzle.solutions[0][0];
    const best = chooseAIMove(game, 5);
    assert.equal(best.r, r);
    assert.equal(best.c, c);
    assert.ok(tip(game, r, c).tag.endsWith(tag));
    if (tag.endsWith('做活')) {
      game.play(r, c);
      for (const [i,j] of best.eye.ends) assert.equal(game.isLegal(i,j).ok, false);
    }
  }
});

test('先提后判无气，劫只能隔手回提，自紧气提示指出对方的提子位置', () => {
  const game = setup([[3,3],[4,2],[5,3]], [[4,3],[3,4],[4,5],[5,4]]);
  assert.match(tip(game, 4, 4).text, /不能马上在 D5/);
  assert.equal(game.play(4, 4).captured.length, 1);
  assert.match(game.play(4, 3).reason, /劫/);
  assert.equal(evaluateMoveCandidate(game, 4, 3), null);
  assert.ok(game.play(0, 1).ok && game.play(1, 1).ok);
  assert.equal(game.play(4, 3).captured.length, 1);
  assert.equal(game.isLegal(4, 4).ok, false);
  const corner = setup([], [[0,1]]);
  assert.equal(tip(corner, 0, 0).level, 'warn');
  assert.match(tip(corner, 0, 0).text, /A8/);
  corner.board[1][0] = 2;
  assert.equal(corner.play(0, 0).ok, false);
  assert.equal(corner.board[0][0], 0);
  assert.equal(corner.turn, 1);
});

test('不推荐自填眼位，停两手后双方面对的空地不计入任何一方', () => {
  const eyes = setup([[0,1],[0,3],[1,0],[1,1],[1,2],[1,3]], []);
  assert.match(tip(eyes, 0, 0).tag, /填眼/);
  assert.ok(getTopRecommendations(eyes, 1, 81).every(m => !m.tags.includes('fill_eye')));
  const game = setup([[2,2]], [[6,6]]);
  assert.equal(game.pass().over, false);
  assert.equal(game.pass().over, true);
  assert.equal(game.isLegal(2, 3).ok, false);
  const result = game.estimateTerritory();
  assert.equal(result.bScore, 1);
  assert.equal(result.wScore, 6.5);
  assert.equal(result.map[2][3], 0);
  assert.equal(chooseAIMove(game).pass, true);
  const settled = new GoEngine(9);
  for (const row of settled.board) {
    row[3] = 1;
    row[4] = 2;
  }
  settled.pass();
  assert.equal(chooseAIMove(settled).pass, true);
});

// A slower independent check: place a stone on a copy, remove neighboring
// dead groups, then count the liberties on the resulting board directly.
test('逐手核对候选点与实际提子、气数，选点和教学不改变原棋盘', () => {
  let seed = 888;
  function pick(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  for (const size of [9, 13, 19]) {
    const game = new GoEngine(size);
    for (let i = 0; i < size * size; i++) {
      const before = JSON.stringify(game.board);
      if (i % 20 === 0) {
        for (const ranked of getTopRecommendations(game, game.turn)) {
          assert.deepEqual(ranked, evaluateMoveCandidate(game, ranked.r, ranked.c));
        }
        const ai = chooseAIMove(game, 1 + pick(5));
        assert.ok(ai.pass || game.isLegal(ai.r, ai.c).ok);
      }
      const points = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) if (!game.board[r][c]) points.push([r,c]);
      }
      while (points.length) {
        const [[r,c]] = points.splice(pick(points.length), 1);
        const trial = game.clone();
        trial.board[r][c] = game.turn;
        let removed = 0;
        for (const [nr,nc] of trial.neighbors(r,c)) {
          if (trial.board[nr][nc] !== 3 - game.turn) continue;
          const group = trial.getGroup(nr,nc);
          if (group.liberties.size) continue;
          removed += group.stones.length;
          for (const [a,b] of group.stones) trial.board[a][b] = 0;
        }
        const group = trial.getGroup(r,c);
        const legal = group.liberties.size > 0 && !(game.ko?.r === r && game.ko.c === c);
        const move = evaluateMoveCandidate(game, r, c);
        assert.equal(Boolean(move), legal);
        assert.equal(JSON.stringify(game.board), before);
        if (!legal) continue;
        assert.equal(move.capturesCount, removed);
        assert.equal(move.selfLibs, group.liberties.size);
        assert.equal(move.selfSize, group.stones.length);
        for (const mode of ['beginner', 'advanced']) {
          const tip = buildTeachingExplanation(move, game.turn, size, mode);
          assert.ok(tip.text.length > 0);
          assert.doesNotMatch(tip.text, /undefined|NaN|Infinity|null/);
        }
        assert.equal(game.play(r, c).captured.length, removed);
        assert.equal(JSON.stringify(game.board), JSON.stringify(trial.board));
        break;
      }
    }
  }
});
