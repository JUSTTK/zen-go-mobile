const { test } = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const core = require('../www/engine.js');
const createGoTutor = require('../www/tutor.js');
const createTurning = require('../www/turning.js');
const { plan, simulate } = createGoTutor(core);
const { GoEngine, BLACK, WHITE, coordStr } = core;
const window = {};
runInNewContext(readFileSync(join(__dirname, '..', 'www', 'puzzles.js'), 'utf8'), {window});

function start(id) {
  const p = window.ZEN_PUZZLES.find(x => x.id === id);
  const game = new GoEngine(9);
  for (const [r,c] of p.black) game.board[r][c] = BLACK;
  for (const [r,c] of p.white) game.board[r][c] = WHITE;
  return game;
}

function replay(game,moves) {
  for (const m of moves) {
    assert.equal(m.color,game.turn);
    assert.match(m.stage,/^(布局|中盘|收官)$/);
    assert.ok(m.note.length);
    assert.doesNotMatch(m.note,/undefined|NaN/);
    const result = m.pass ? game.pass() : game.play(m.r,m.c);
    assert.ok(result.ok,result.reason);
  }
}

const tutor = createGoTutor(core,createTurning(core));
function forecasts(game,choice) {
  const before = game.clone();
  const reading = tutor.plan(game,choice);
  const rows = reading.options.map(option=>({...option,moves:[]}));
  const iterator = tutor.compare(game,reading);
  let part;
  while (!(part=iterator.next()).done) {
    if (part.value.probe) continue;
    const {index,total,moves,summary,edge} = part.value;
    const row = rows[index];
    row.moves.push(...moves);
    assert.equal(total,row.moves.length);
    if (!summary) continue;
    assert.equal(summary.total,row.moves.length);
    assert.equal(row.moves[0].r,row.move.r);
    assert.equal(row.moves[0].c,row.move.c);
    const copy = game.clone();
    replay(copy,row.moves);
    assert.equal(copy.over,summary.over);
    if (copy.over) {
      const diff = copy.estimateTerritory(true).diff;
      assert.equal(summary.score.diff,diff);
      assert.equal(edge,game.turn === BLACK ? diff : -diff);
    } else assert.equal(edge,null);
    Object.assign(row,{summary,edge});
  }
  if (part.value.extra) {
    const extra = part.value.extra, copy = game.clone();
    replay(copy,extra.moves);
    assert.ok(copy.over);
    assert.equal(extra.edge,copy.estimateTerritory(true).diff * (game.turn===BLACK ? 1 : -1));
    rows.push(extra);
  }
  assert.deepEqual(game,before);
  assert.deepEqual(rows[0].moves.slice(0,reading.moves.length),reading.moves);
  assert.equal(rows.filter(row=>!!row.summary).length,rows.length);
  return {reading,rows,...part.value};
}

function midgame(count) {
  const game = new GoEngine(9);
  const points = 'C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3 F8 D2 E2 F2 C2 E1 ' +
    'B3 B2 A3 A4 F6 A2 C1 D1 B1 A1 H8 H3 H6 G4 G2 G1 G5 H2 F4 H5 F5 D3 E9 H1 F9 B8';
  for (const [x,y] of points.split(' ').slice(0,count)) assert.ok(game.play(9-Number(y),core.COLS.indexOf(x)).ok);
  return game;
}

test('黑棋从空盘同时对照推荐、备选和易错走法，目差来自每条线的实际终局', () => {
  const {rows,reading,recommended,winning} = forecasts(new GoEngine(9));
  assert.equal(reading.advice.key,'build');
  assert.equal(reading.advice.edge,null);
  assert.equal(new Set(rows.map(row=>row.move.r*32+row.move.c)).size,3);
  assert.ok(winning && rows[recommended].edge>0);
  const risk = rows.find(row=>row.role==='risk');
  assert.match(risk.note,/贴边/);
  assert.ok(risk.edge<0);
  assert.ok(rows[recommended].summary.turning);
});

test('执白比较发现原路线落后，推荐领先的新路线，回到转折换一手可独立重算', () => {
  const game = midgame(1);
  const {rows,recommended,winning,update} = forecasts(game);
  assert.ok(rows[0].edge < 0 && rows[recommended].edge > 0 && winning);
  assert.deepEqual(update.moves,rows[recommended].moves.slice(0,6));
  assert.deepEqual(update.options[0].move,rows[recommended].move);
  const {step,fix} = rows[0].summary.turning;
  assert.equal(step,23);
  assert.equal(coordStr(fix.r,fix.c,9),'F2');
  const prefix = rows[0].moves.slice(0,step-1).concat(fix);
  const iterator = simulate(game,prefix);
  const check = game.clone();
  replay(check,prefix.slice(0,-1));
  assert.ok(check.play(fix.r,fix.c).ok);
  let result;
  while (!(result=iterator.next()).done) replay(check,result.value.moves);
  assert.ok(check.over && check.estimateTerritory(true).diff<0);
  assert.equal(result.value.score.diff,check.estimateTerritory(true).diff);
  assert.equal(game.turn,WHITE);
});

test('根据实战形势选择反击、扩大和守住优势，翻盘不能覆盖自选起手', () => {
  const game = midgame(12);
  const {reading,rows,recommended} = forecasts(game);
  assert.equal(reading.advice.key,'fight');
  assert.ok(reading.advice.edge<0 && rows[recommended].edge>0);
  const custom = forecasts(game,{r:0,c:0});
  assert.equal(custom.rows[0].role,'custom');
  assert.deepEqual(custom.rows[0].move,{r:0,c:0});
  assert.equal(custom.update,undefined);
  assert.equal(plan(midgame(15)).advice.key,'grow');
  assert.equal(plan(midgame(36)).advice.key,'hold');
  assert.equal(tutor.strategy(midgame(36),WHITE).key,'fight');
});

test('收官无胜线时保留真实负分，优先选损失较小的合理走法', () => {
  const game = midgame(51);
  const {rows,winning,recommended} = forecasts(game);
  assert.equal(winning,false);
  assert.ok(rows.every(row=>row.edge<0));
  assert.equal(rows[recommended].edge,Math.max(...rows.filter(r=>r.role!=='risk').map(r=>r.edge)));
});

test('原候选都落后时扩大搜索范围，让执白玩家看到额外的反击路线', () => {
  const game = new GoEngine(13);
  game.play(3,9);
  const {rows,recommended,winning,update,extra} = forecasts(game);
  assert.ok(rows.slice(0,-1).every(row=>row.edge < 0));
  assert.ok(winning && extra.edge>0);
  assert.equal(rows[recommended],extra);
  assert.deepEqual(update.options[0].move,extra.move);
  assert.equal(new Set(rows.map(r=>r.move.r*32+r.move.c)).size,rows.length);
});

test('从布局路线推演整盘，分段只返回新增手数，终局可独立数子复核', () => {
  for (const size of [9,13,19]) {
    const game = new GoEngine(size);
    const before = JSON.stringify(game);
    const line = plan(game);
    assert.equal(line.stage,'布局');
    assert.match(line.summary,/四个角/);
    assert.equal(line.moves.length,6);
    assert.equal(new Set(line.moves.slice(0,4).map(m=>m.note)).size,4);
    const prefix = JSON.stringify(line.moves);
    const replayed = game.clone();
    replay(replayed,line.moves);
    let total = line.moves.length;
    const stages = new Set([line.stage]);
    const iterator = simulate(game,line.moves);
    let result;
    while (true) {
      const {done,value} = iterator.next();
      if (done) { result = value; break; }
      assert.ok(value.moves.length >= 1 && value.moves.length <= 4);
      replay(replayed,value.moves);
      for (const m of value.moves) stages.add(m.stage);
      total += value.moves.length;
      assert.equal(value.total,total);
      assert.ok(total <= value.limit);
    }
    assert.deepEqual([...stages],['布局','中盘','收官']);
    assert.equal(result.total,total);
    assert.equal(result.over,true);
    assert.equal(result.reason,'passed');
    assert.equal(replayed.over,true);
    assert.equal(replayed.passes,2);
    const {bScore,wScore,diff,komi} = replayed.estimateTerritory(true);
    assert.deepEqual(result.score,{bScore,wScore,diff,komi});
    assert.equal(JSON.stringify(line.moves),prefix);
    assert.equal(JSON.stringify(game),before);
  }
});

test('自选第一手会改变路线，解释坐标和应手与实际落子一致', () => {
  const game = new GoEngine(9);
  game.play(0,1);
  const before = JSON.stringify(game);
  const original = plan(game);
  const alternate = plan(game,{r:0,c:0});
  assert.deepEqual([alternate.moves[0].r,alternate.moves[0].c,alternate.moves[0].color],[0,0,WHITE]);
  assert.match(alternate.why,/A9.*A8.*一口气/);
  const best = original.moves[0];
  assert.ok(alternate.why.includes(coordStr(best.r,best.c,9)));
  for (const m of alternate.moves.slice(1,3)) assert.ok(alternate.next.includes(coordStr(m.r,m.c,9)));
  replay(game.clone(),alternate.moves);
  assert.throws(() => plan(game,{r:0,c:1}),RangeError);
  assert.throws(() => simulate(game,[{r:1,c:1,color:BLACK}]).next(),RangeError);
  assert.equal(JSON.stringify(game),before);
});

test('全局观察会指出提子救棋、眼位和追赶，已切入的战术路线可以重放', () => {
  for (const [id,pattern] of [['p19',/一口气/],['p4',/直三/],['p27',/追赶|打吃/]]) {
    const game = start(id);
    const line = plan(game);
    assert.match(line.summary,pattern);
    replay(game.clone(),line.moves);
    assert.ok(line.why.includes(coordStr(line.moves[0].r,line.moves[0].c,9)));
  }
});

test('讲断点时指出附近两块棋，帮助学员直接在盘上寻找连接点', () => {
  const game = new GoEngine(9);
  for (const [r,c] of [[2,2],[6,6],[2,6],[6,2],[5,4],[4,6],[2,4],[5,7],[3,3],[3,7]]) {
    assert.ok(game.play(r,c).ok);
  }
  const line = plan(game);
  assert.equal(line.title,'抢断点');
  assert.match(line.summary,/G5/);
  assert.match(line.summary,/H6/);
  assert.match(line.why,/G6/);
});

test('遵守简单劫规则和双方停手，终局不再生成棋子', () => {
  const game = new GoEngine();
  game.ko = {r:2,c:2};
  const line = plan(game);
  assert.match(line.summary,/打劫.*C7/);
  assert.throws(()=>plan(game,game.ko),/劫/);
  game.pass();
  const finish = plan(game,{pass:true});
  assert.equal(finish.moves.length,1);
  assert.equal(finish.moves[0].pass,true);
  const result = simulate(game,finish.moves).next();
  assert.ok(result.done && result.value.over && result.value.total === 1);
  assert.equal(game.over,false);
  game.pass();
  assert.deepEqual(plan(game).moves,[]);
  assert.equal(simulate(game).next().value.total,0);
});

test('独立注入工厂不依赖浏览器环境，超长前缀被拒绝', () => {
  const factory = runInNewContext('(' + createGoTutor.toString() + ')');
  const ai = factory(core);
  const game = new GoEngine(9);
  const line = ai.plan(game);
  assert.match(line.title,/角/);
  replay(game.clone(),line.moves);
  assert.throws(() => ai.simulate(game,Array(163).fill({pass:true})).next(),/上限/);
});

test('循环棋局和手数上限都不会冒充终局', () => {
  // Black fills the board while White passes. White plays in the last
  // corner and takes all 80 stones. A white stone originally in that
  // corner would have been captured and re-created in the process.
  const prefix = [];
  for (let i = 0; i < 80; i++) {
    prefix.push({r:Math.floor(i/9),c:i%9});
    if (i < 79) prefix.push({pass:true});
  }
  prefix.push({r:8,c:8});
  const game = new GoEngine();
  game.board[8][8] = WHITE;
  const cycle = simulate(game,prefix).next();
  assert.equal(cycle.done,true);
  assert.equal(cycle.value.reason,'cycle');
  assert.equal(cycle.value.over,false);
  assert.equal(cycle.value.score,null);
  game.reset();
  prefix.push({r:0,c:0},{r:0,c:1});
  const limit = simulate(game,prefix).next();
  assert.equal(limit.done,true);
  assert.equal(limit.value.reason,'limit');
  assert.equal(limit.value.over,false);
  assert.equal(limit.value.score,null);
});
