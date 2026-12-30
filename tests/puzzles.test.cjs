const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const read = file => readFileSync(join(__dirname, '..', 'www', file), 'utf8');
const { GoEngine, BLACK, WHITE } = require('../www/engine.js');
const window = {};
runInNewContext(read('puzzles.js'), { window });
const puzzles = window.ZEN_PUZZLES;
const point = ([column, row]) => [9 - Number(row), 'ABCDEFGHJ'.indexOf(column)];

function setup(p) {
  const game = new GoEngine(9);
  for (const [color, stones] of [[BLACK, p.black], [WHITE, p.white]]) {
    for (const [r, c] of stones) {
      assert.ok(game.inBounds(r, c), p.title);
      assert.equal(game.board[r][c], 0, p.title + ' 初始图有棋子重叠');
      game.board[r][c] = color;
    }
  }
  for (const stone of [...p.black, ...p.white]) {
    assert.ok(game.getGroup(...stone).liberties.size, p.title + ' 初始图有无气的棋');
  }
  return game;
}

function replay(id, count) {
  const p = puzzles.find(p => p.id === id);
  const game = setup(p);
  for (const move of p.solutions[0].slice(0, count)) assert.ok(game.play(...move).ok, p.title);
  return game;
}

test('保留旧题进度，四个难度都有完整的题干、提示和逐手解释', () => {
  const ids = new Set(puzzles.map(p => p.id));
  assert.equal(ids.size, puzzles.length);
  for (let i = 1; i <= 80; i++) assert.ok(ids.has('p' + i));
  for (const tier of ['启蒙', '初级', '中级', '高级']) {
    assert.ok(puzzles.filter(p => p.tier === tier).length >= 20, tier);
  }
  assert.deepEqual([...new Set(puzzles.map(p => p.topic))].sort(), ['提子', '救棋', '做眼', '破眼', '对杀', '打劫', '征子', '手筋', '打吃', '取舍', '数气', '连接'].sort());
  for (const p of puzzles) {
    assert.ok([p.title, p.goal, p.desc, ...p.hints, p.winMsg, p.failMsg, ...p.steps].every(s => s.trim()), p.id);
    assert.ok(p.solutions.length, p.id);
    assert.equal(new Set(p.solutions.map(line => JSON.stringify(line))).size, p.solutions.length);
    for (const line of p.solutions) {
      assert.equal(line.length % 2, 1, p.title + ' 要由黑棋完成');
      assert.equal(line.length, p.steps.length, p.title);
      assert.equal(p.hints.length, (line.length + 1) / 2, p.title + ' 每次轮到黑棋时都要有提示');
    }
  }
});

test('逐条回放所有变化，检查落子、提子和轮次', () => {
  // An omitted puzzle is a non-capturing exercise, e.g. making two eyes.
  const takes = {
    p41: [2], p42: [3], p47: [0, 0, 1], p48: [2], p49: [0, 0, 3], p50: [0, 0, 2], p51: [1], p52: [0, 0, 2],
    p53: [0, 0, 1], p54: [0, 0, 10], p55: [...Array(8).fill(0), 6], p56: [0, 0, 0, 0, 4], p57: [0, 0, 1],
    p59: [0, 0, 0, 2, 0, 1, 15], p60: [0, 1, 5], p61: [0, 0, 8],
    p63: [0, 0, 0, 0, 1, 0, 2], p64: [1, 0, 0, 1, 0, 0, 3],
    p70: [3], p72: [0,0,2], p73: [0,1,0], p74: [0,0,1], p75: [0,0,1],
    p79: [...Array(18).fill(0),10], p80: [1,0,0,1,0,0,1],
    p1: [1], p2: [0, 0, 1], p3: [0, 0, 2], p7: [0, 1, 3],
    p11: [1], p12: [1], p13: [2], p14: [3], p15: [2], p16: [4],
    p19: [2], p20: [1], p22: [1], p23: [2], p24: [0, 0, 3],
    p27: [0, 0, 0, 0, 0, 0, 4], p30: [0, 0, 4], p31: [1],
    p32: [0, 0, 0, 0, 4], p35: [0, 2, 0, 1, 5], p36: [...Array(14).fill(0), 8],
    p37: [0, 0, 3], p38: [0, 0, 0, 0, 18], p40: [1, 0, 0, 1, 0, 0, 1]
  };
  for (const p of puzzles) {
    for (const line of p.solutions) {
      const game = setup(p);
      // 逃征可以在第七手先提追兵，也可以再逃一手后提。
      const expected = p.id === 'p62'
        ? line.map((move, i) => i % 2 === 0 && move.join(',') === point('F6').join(',') ? 1 : 0)
        : takes[p.id];
      line.forEach(([r, c], i) => {
        const step = p.title + ' 第 ' + (i + 1) + ' 手';
        assert.equal(game.turn, i % 2 === 0 ? BLACK : WHITE, step);
        const result = game.play(r, c);
        assert.ok(result.ok, step + ' ' + result.reason);
        const take = p.id === 'p77' && i === 2 ? (r === 7 ? 2 : 1) : expected?.[i] ?? 0;
        assert.equal(result.captured.length, take, step);
      });
      if (p.id === 'p62') {
        assert.equal(expected.reduce((a, n) => a + n, 0), 1);
        assert.ok(game.getGroup(...point('C3')).liberties.size >= 3);
      }
    }
  }
});

test('做活题的眼位不可直接填入，接不归和打劫的禁着点正确', () => {
  const eyes = {
    p4: 'D9 F9', p6: 'B9 A8', p10: 'D8', p22: 'C9 E9',
    p25: 'D5 F5 E4', p29: 'D4 G4', p34: 'C5 D6', p8: 'E9',
    p47: 'D1 G1', p57: 'D5', p63: 'D4', p74: 'D2', p75: 'C6 E6', p76: 'D4 E5'
  };
  for (const [id, locations] of Object.entries(eyes)) {
    const game = replay(id);
    for (const s of locations.split(' ')) {
      const [r, c] = point(s);
      assert.equal(game.board[r][c], 0, id);
      assert.equal(game.isLegal(r, c, WHITE).ok, false, id + ' ' + s);
    }
  }
  assert.equal(replay('p51').isLegal(...point('D5')).ok, false);
  assert.equal(replay('p64', 4).isLegal(...point('E6')).ok, false);
  assert.equal(replay('p64', 6).ko, null);
  assert.equal(replay('p20').isLegal(...point('D5')).ok, false);
  assert.equal(replay('p31').ko, null);
  assert.equal(replay('p40', 4).isLegal(...point('E5')).ok, false);
  assert.equal(replay('p40', 6).isLegal(...point('E5')).ok, true);
});

test('对杀和双活题的公气准确，双活中谁先填公气谁被吃', () => {
  function liberties(game, stone) {
    return new Set(game.getGroup(...point(stone)).liberties);
  }
  for (const [id, black, white, eyes] of [['p30', 'E3', 'E4', 0], ['p37', 'E3', 'G4', 1], ['p39', 'C3', 'E4', 0], ['p61', 'D4', 'D6', 0]]) {
    const seki = id === 'p39' || id === 'p61';
    const game = replay(id, seki ? 1 : 2);
    const friendly = liberties(game, black);
    const enemy = liberties(game, white);
    assert.equal(enemy.size, seki ? 2 : 1, id);
    assert.equal(friendly.size, enemy.size + eyes, id);
    for (const liberty of enemy) assert.ok(friendly.has(liberty), id);
  }
  for (const [id, a, b] of [['p39', 'D4', 'F4'], ['p61', 'D5', 'F5']]) {
    for (const color of [BLACK, WHITE]) {
      for (const [first, last] of [[a, b], [b, a]]) {
        const game = replay(id, 1);
        assert.ok(game.play(...point(first), color).ok);
        const result = game.play(...point(last));
        assert.ok(result.ok && result.captured.length > 1);
      }
    }
  }
});

test('破眼题的第一手能应对围空内的所有白棋防守', () => {
  // These enclosures have no outside liberties. White can play anywhere
  // inside or play elsewhere (pass). Black must find at least one continuation
  // against each reply. Restrict the search to a finite, proven capture.
  const spaces = {
    p5: 'B1 C1 D1', p21: 'F5 G5 G4', p26: 'D1 E1 F1 E2',
    p9: 'D5 E5 F5 D4 E4', p33: 'D5 E5 F5 D4 E4 E6', p38: 'D5 E5 F5 E6 E4', p59: 'D5 E5 D4 E4'
  };
  for (const [id, coords] of Object.entries(spaces)) {
    const [r, c] = puzzles.find(p => p.id === id).white[0];
    const space = coords.split(' ').map(point);
    const memo = new Map();
    function canCapture(game, remaining) {
      if (game.board[r][c] !== WHITE) return true;
      if (!remaining) return false;
      const state = space.map(([y, x]) => game.board[y][x]).join('');
      const key = [state, game.turn, game.ko?.r, game.ko?.c, remaining].join(',');
      if (memo.has(key)) return memo.get(key);
      const black = game.turn === BLACK;
      const choices = black ? space : [...space, null];
      let result = !black;
      for (const move of choices) {
        const next = game.clone();
        if (move && !next.play(...move).ok) continue;
        if (!move) next.pass();
        result = canCapture(next, remaining - 1);
        if (result === black) break;
      }
      memo.set(key, result);
      return result;
    }
    const puzzle = puzzles.find(p => p.id === id);
    const starts = new Set(puzzle.solutions.map(line => line[0].join(',')));
    if (id === 'p59') assert.equal(starts.size, 4);
    for (const first of starts) {
      const game = setup(puzzle);
      game.play(...first.split(',').map(Number));
      assert.equal(canCapture(game, 30), true, id + ' ' + first);
    }
  }
});

test('新增题型的反打、征子和救棋符合提示中的气数', () => {
  for (const [id, stone, counts] of [
    ['p18', 'D4', [1, 2]], ['p65','E5',[3,5]], ['p68','B8',[1,3]], ['p71','C5',[1,2]],
    ['p73','C6',[1,3,3,5]], ['p78','D6',[1,2,1,3]], ['p80','A9',[2,2,1,2]],
    ['p46', 'D5', [1, 2]], ['p46', 'E6', [2, 1]],
    ['p52', 'E5', [2, 2, 1, 0]], ['p58', 'C4', [1, 2, 1, 5]],
    ['p60', 'D5', [2, 1, 1, 0]], ['p62', 'C3', [1, 2, 1, 2, 1, 2, 1, 2, 1, 3]],
    ['p64', 'A9', [2, 2, 1, 2]], ['p64', 'J2', [2, 2, 2, 2, 2, 1, 1, 0]]
  ]) {
    counts.forEach((expected, i) => {
      assert.equal(replay(id, i).getGroup(...point(stone)).liberties.size, expected, id + ' 第 ' + i + ' 手');
    });
  }
});

test('连接只能暂时解围，继续追赶仍然可以提走整串棋', () => {
  const game = replay('p18');
  for (const s of ['E5', 'E3']) {
    assert.ok(game.play(...point(s)).ok);
    assert.equal(game.getGroup(...point('D4')).liberties.size, 1);
  }
  assert.equal(game.play(...point('E2')).captured.length, 4);
});

test('新增练习不能只将已有棋形旋转或翻面', () => {
  const positions = new Map();
  for (const p of [...puzzles].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))) {
    const keys = [];
    for (const swap of [true, false]) {
      for (const flipY of [true, false]) {
        for (const flipX of [true, false]) {
          keys.push([p.black, p.white].map(group => group.map(([r, c]) => {
            if (swap) [r, c] = [c, r];
            return (flipY ? 8 - r : r) * 9 + (flipX ? 8 - c : c);
          }).sort().join(',')).join('/'));
        }
      }
    }
    const key = keys.sort()[0];
    if (Number(p.id.slice(1)) > 40) assert.ok(!positions.has(key), p.id + ' 重复了 ' + positions.get(key));
    positions.set(key, p.id);
  }
});

test('变式局面去重，目标、局部眼位和每条路线随棋盘一起变换', () => {
  const key = item => [item.black,item.white].map(g => g.map(([r,c]) => r*9 + c).sort().join(',')).join('/');
  const seen = new Set(puzzles.map(key));
  window.ZEN_VARIANTS.forEach((variants,index) => {
    const p = puzzles[index];
    for (const v of variants) {
      assert.equal(v.id,p.id);
      assert.ok(!seen.has(key(v)),v.id);
      seen.add(key(v));
      const start = setup(v);
      for (const [r,c] of v.space || []) assert.equal(start.board[r][c],0);
      for (const [r,c] of v.rule?.targets || []) assert.ok(start.board[r][c],v.id);
      for (const line of v.solutions) {
        const game = start.clone();
        for (const move of line) assert.ok(game.play(...move).ok,v.id);
      }
    }
  });
  assert.ok(seen.size >= 300);
  assert.equal(seen.size,window.ZEN_POSITION_COUNT);
});
