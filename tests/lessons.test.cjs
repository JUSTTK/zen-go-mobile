const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = name => readFileSync(join(__dirname, '..', 'www', name), 'utf8');
const { GoEngine } = require('../www/engine.js');
const window = {};
runInNewContext(source('lessons.js'), { window });
const lessons = window.ZEN_LESSONS;
runInNewContext(source('puzzles.js'), { window });

function initialBoard(lesson) {
  const game = new GoEngine(9);
  for (const [color, positions] of [[1, lesson.black], [2, lesson.white]]) {
    for (const [r, c] of positions) {
      assert.ok(game.inBounds(r, c), lesson.title);
      assert.equal(game.board[r][c], 0, lesson.title + ' 摆子重叠');
      game.board[r][c] = color;
    }
  }
  for (const [r, c] of [...lesson.black, ...lesson.white]) {
    assert.ok(game.getGroup(r, c).liberties.size, lesson.title + ' 初始图有无气的棋');
  }
  return game;
}

test('保留旧版进度，每课都有任务、逐手解说和完整测验', () => {
  const ids = new Set(lessons.map(l => l.id));
  assert.equal(ids.size, lessons.length);
  for (let i = 1; i <= 35; i++) assert.ok(ids.has('l' + i));
  for (const lesson of lessons) {
    const { title, stage, prose, tip, demo, steps, quiz } = lesson;
    assert.ok(demo.length > 0);
    assert.equal(steps.length, demo.length, title);
    assert.ok([title, stage, prose, tip, ...steps, quiz.question, ...quiz.options, quiz.explain].every(s => s.trim()));
    assert.equal(quiz.options.length, 3);
    assert.equal(new Set(quiz.options).size, 3);
    assert.ok(Number.isInteger(quiz.answer) && quiz.answer >= 0 && quiz.answer < quiz.options.length);
  }
});

test('五个章节各有七课，课后练习指向可用的棋题', () => {
  const stages = ['落子与数气', '吃子与救棋', '做眼与手筋', '布局与方向', '收官与复盘'];
  assert.deepEqual([...new Set(lessons.map(l => l.stage))], stages);
  const puzzles = new Set(window.ZEN_PUZZLES.map(p => p.id));
  for (const stage of stages) {
    const chapter = lessons.filter(l => l.stage === stage);
    assert.ok(chapter.length >= 7, stage);
    assert.ok(chapter.filter(l => l.practice).length >= 4, stage);
    for (const l of chapter) {
      if ('practice' in l) assert.ok(puzzles.has(l.practice), l.title + ' 的练习不存在');
    }
  }
});

test('每手黑棋都有自己的提示，后续提示不直接写出坐标', () => {
  for (const { title, demo, tip, followups = [] } of lessons) {
    const turns = demo.filter(([, , color]) => color === 1).length;
    assert.equal(followups.length, turns - 1, title);
    assert.equal(new Set([tip, ...followups]).size, turns, title);
    for (const hint of followups) {
      assert.ok(hint.trim(), title);
      assert.doesNotMatch(hint, /[A-HJ]\d|\d\s*[,，]\s*\d/i, title);
    }
  }
});

test('全部示范都能在游戏引擎中按顺序落子，轮次与提子数正确', () => {
  const captures = {
    l1: [1], l12: [2], l14: [1], l15: [0, 0, 1], l2: [1, 0, 0, 1],
    l16: [3], l17: [0, 0, 14], l18: [0, 1, 3], l19: [0, 0, 0, 0, 0, 0, 4], l25: [0, 0, 2],
    l27: [2, 1], l28: [0, 0, 2], l30: [0, 0, 1], l31: [0, 0, 2], l34: [0, 0, 4], l35: [0, 0, 8]
  };
  for (const lesson of lessons) {
    const game = initialBoard(lesson);
    lesson.demo.forEach(([r, c, color], i) => {
      const step = lesson.title + ' 第 ' + (i + 1) + ' 手';
      assert.equal(color, game.turn, step);
      const result = game.play(r, c, color);
      assert.ok(result.ok, step + ' ' + result.reason);
      assert.equal(result.captured.length, captures[lesson.id]?.[i] ?? 0, step);
      assert.ok(game.getGroup(r, c).liberties.size, step);
    });
  }
});

function replay(id, moves) {
  const lesson = lessons.find(l => l.id === id);
  const game = initialBoard(lesson);
  for (const move of lesson.demo.slice(0, moves)) game.play(...move);
  return game;
}

test('数气、打吃、征子和对杀的提示与每步实际气数一致', () => {
  const examples = [
    // 课程、目标棋子、初始气数以及每次落子后的气数
    ['l10', 0, 0, [2, 1, 2]],
    ['l11', 4, 4, [1, 3, 2, 3]],
    ['l13', 4, 4, [2, 1, 3]],
    ['l14', 4, 4, [1, 2]],
    ['l15', 3, 4, [2, 1, 3]],
    ['l15', 4, 5, [2, 1, 1, 0]],
    ['l2', 6, 6, [2, 2, 1, 2]],
    ['l17', 2, 2, [3, 2, 1, 0]],
    ['l18', 1, 4, [2, 1, 1, 0]],
    ['l19', 6, 6, [2, 1, 2, 1, 2, 1, 1, 0]],
    ['l21', 1, 2, [1, 3]],
    ['l25', 3, 3, [2, 1, 1, 0]],
    ['l25', 4, 3, [2, 2, 1, 3]],
    ['l26', 4, 3, [6, 7, 6]],
    ['l27', 0, 2, [0, 1, 0]],
    ['l28', 7, 4, [2, 1, 1, 0]],
    ['l29', 4, 3, [1, 2, 2]],
    ['l29', 3, 4, [2, 1, 4]],
    ['l30', 1, 1, [4, 3, 2, 2]],
    ['l31', 4, 4, [2, 2, 1, 0]],
    ['l33', 3, 3, [0, 0, 2, 1]],
    ['l34', 6, 2, [2, 2, 1, 3]],
    ['l34', 4, 3, [2, 1, 1, 0]],
    ['l35', 6, 2, [2, 2, 1, 6]],
    ['l35', 4, 3, [3, 2, 1, 0]]
  ];
  for (const [id, r, c, counts] of examples) {
    counts.forEach((expected, i) => {
      assert.equal(replay(id, i).getGroup(r, c).liberties.size, expected, id + ' 第 ' + i + ' 手');
    });
  }
});

test('练习棋形符合禁着、打劫、真眼和贴目讲解', () => {
  assert.equal(replay('l12', 0).isLegal(4, 1).ok, false);
  assert.equal(replay('l2', 1).isLegal(4, 3).ok, false);
  assert.equal(replay('l2', 3).isLegal(4, 3).ok, true);
  assert.equal(replay('l2').isLegal(4, 4).ok, false);
  const eyes = replay('l4');
  assert.equal(eyes.isLegal(0, 3).ok, false);
  assert.equal(eyes.isLegal(0, 5).ok, false);
  const score = replay('l24').estimateTerritory();
  assert.equal(score.bScore, 41);
  assert.equal(score.wScore, 45.5);
});

test('小测的其他走法也能在对应棋盘上重现', () => {
  function play(id, count, moves) {
    const game = replay(id, count);
    for (const [r, c] of moves) assert.ok(game.play(r, c).ok, id);
    return game;
  }
  // 反向打吃让白棋逃到中央，立刻就有三口气。
  const chase = play('l28', 0, [[8, 4], [6, 4]]);
  assert.equal(chase.getGroup(7, 4).liberties.size, 3);
  // 直四改从另一边隔开，依然可提子做两眼。
  const eyes = play('l30', 0, [[0, 4], [0, 3], [0, 2]]);
  for (const c of [3, 5]) assert.equal(eyes.isLegal(0, c).ok, false);
  // 枷的另一条逃跑路线一样会被吃。
  const net = play('l31', 1, [[4, 5], [5, 4]]);
  assert.equal(net.board[4][4], 0);
  assert.equal(net.board[4][5], 0);
  // 尖和跳并不直接连接，竹节形从另一边应也可以连上。
  const jump = replay('l32');
  for (const pos of [[6, 2], [5, 3], [3, 3]]) assert.equal(jump.getGroup(...pos).stones.length, 1);
  const bridge = play('l33', 1, [[4, 3], [3, 3]]);
  assert.equal(bridge.getGroup(3, 2).stones.length, 5);
  // 对杀先填公气会被提掉，双活中哪一方先填都会被提。
  const race = play('l34', 0, [[5, 3], [6, 5]]);
  assert.equal(race.board[6][2], 0);
  for (const color of [1, 2]) {
    const seki = replay('l35', 1);
    assert.ok(seki.play(5, 5, color).ok);
    assert.ok(seki.play(5, 3).captured.length > 1);
  }
});
