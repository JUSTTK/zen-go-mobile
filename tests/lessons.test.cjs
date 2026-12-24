const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = name => readFileSync(join(__dirname, '..', 'www', name), 'utf8');
const page = source('index.html');
const engine = page.slice(page.indexOf('class GoEngine'), page.indexOf('function coordStr'));
const GoEngine = runInNewContext(engine + '\nGoEngine', { EMPTY: 0, BLACK: 1, WHITE: 2 });
const window = {};
runInNewContext(source('lessons.js'), { window });
const lessons = window.ZEN_LESSONS;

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
  for (let i = 1; i <= 8; i++) assert.ok(ids.has('l' + i));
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
    l16: [3], l17: [0, 0, 14], l18: [0, 1, 3], l19: [0, 0, 0, 0, 0, 0, 4], l25: [0, 0, 2]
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
    ['l25', 4, 3, [2, 2, 1, 3]]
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
