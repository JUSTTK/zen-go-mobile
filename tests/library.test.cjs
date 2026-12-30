const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../www/engine.js');
const {GoEngine,BLACK,WHITE} = core;
const {parseSGF,checkMatch,archive,sandbox,maxSize} = require('../www/library.js')(core);

test('SGF 解析主线、停手和转义文本，坐标与当前存档格式一致', () => {
  for (const size of [9,13,19]) {
    const {match,notice} = parseSGF('\uFEFF\n(;GM[1] FF[4] SZ['+size+'] KM[6.5] C[;W[zz\\] (;)\\\\]\n;B[ca]MA[aa][bb];W[ab];B[];W[tt])');
    assert.equal(match.gameConfig.size,size);
    assert.equal(match.gameConfig.mode,'local');
    assert.match(notice,/6.5/);
    assert.equal(match.currentStep,4);
    assert.equal(match.activeBranchIdx,0);
    assert.deepEqual(match.lines[0].moves.map(m => m[0]),[2,32,-1,-1]);
    const game = new GoEngine(size);
    for (const [point,rate] of match.lines[0].moves) {
      if (point === -1) game.pass(); else game.play(point>>5,point%32);
      assert.equal(rate,game.estimateTerritory().winRateB);
    }
    assert.equal(game.over,true);
    checkMatch(match);
  }
  const exported = parseSGF('(;GM[1]FF[4]SZ[9]KM[5.5]PB[Black]PW[White];B[cc];W[gg])');
  assert.equal(exported.notice,'');
  assert.equal(parseSGF('(;B[ss])').match.gameConfig.size,19);
});

test('不默默忽略分支、让子、坏格式、超大棋谱或多局文件', () => {
  for (const text of [
    '(;GM[2];B[cc])','(;SZ[09];B[cc])','(;SZ[10];B[cc])','(;SZ[9:9];B[cc])',
    '(;AB[cc];W[bb])','(;HA[2];B[cc])','(;B[cc];AE[cc])','(;W[aa]PL[W])',
    '(;SZ[9];B[cc]W[gg])','(;B[aa]B[bb])','(;B[cc][dd])','(;B[zz])',
    '(;B[aa])(;B[bb])','(;B[aa](;W[bb])(;W[cc]))','(;B[aa])x','(;C[;B[aa\\]])',
    '(;B[aa]C[', '(;Baa])','(;B[aa];SZ[13])','(;GM[1])', 'x'.repeat(maxSize+1)
  ]) assert.throws(() => parseSGF(text), Error, text.slice(0,80));
});

const ko = '(;SZ[9];B[bc];W[cc];B[dc];W[bd];B[cb];W[dd];B[ii];W[ce];B[cd]';
test('SGF 使用实战规则检查轮次、禁入点、劫与终局，提示出错手数', () => {
  assert.throws(() => parseSGF('(;B[dd];B[ff])'),/第 2 手.*白棋/);
  assert.throws(() => parseSGF('(;B[dd];W[dd])'),/第 2 手.*已有棋子/);
  assert.throws(() => parseSGF('(;B[ba];W[gg];B[ab];W[aa])'),/第 4 手.*没气/);
  assert.throws(() => parseSGF(ko+';W[cc])'),/第 10 手.*劫/);
  assert.throws(() => parseSGF('(;B[];W[];B[aa])'),/第 3 手.*停手/);
  checkMatch(parseSGF(ko+';W[aa];B[hi];W[cc])').match);
});

function withBranches() {
  const {match} = parseSGF('(;SZ[9];B[aa];W[bb];B[cc])');
  match.gameConfig.mode = 'tutor';
  match.gameConfig.style = 'aggressive';
  match.lines.push({parent:0,fork:2,moves:[[37,65,6]]});
  match.lines.push({parent:1,fork:1,moves:[[66,45],[97,53]]});
  match.activeBranchIdx = 2;
  match.currentStep = 1;
  return match;
}
test('存档恢复前校验所有变化，包括从上一个分叉之前开始的变化', () => {
  checkMatch(withBranches());
  for (const corrupt of [
    m => m.lines[2].parent = 2,
    m => m.lines[1].fork = 4,
    m => m.lines[1].moves[0][0] = 0,
    m => m.lines[1].moves[0][2] = 33,
    m => m.lines[0].moves[0][0] = 2**32,
    m => m.lines[0].moves[2][1] = 110,
    m => m.currentStep = 4,
    m => m.activeBranchIdx = 5
  ]) {
    const match = withBranches();
    corrupt(match);
    assert.throws(() => checkMatch(match));
  }
});

test('多局存档区分进度和分支，改名与删除只影响目标记录，写入失败不覆盖旧棋谱', () => {
  let raw;
  const storage = {
    getItem:() => raw,
    setItem:(key,value) => { assert.equal(key,'saved'); raw = value; }
  };
  const db = archive(storage,'saved');
  const match = withBranches();
  const original = db.save(match,'自动');
  db.change(original,'保留这局');
  assert.equal(db.save(match,'自动').name,'保留这局');
  assert.equal(db.list().length,1);
  match.currentStep = 3;
  db.save(match,'试走');
  match.lines[0].moves.push([-1,41]);
  db.save(match,'停手');
  assert.equal(db.list().length,3);
  assert.deepEqual(db.list()[2].match,withBranches());
  db.change(db.list()[1],null);
  assert.deepEqual(db.list().map(r => r.name),['停手','保留这局']);
  const before = raw;
  storage.setItem = () => { throw Error('quota'); };
  assert.throws(() => db.save(parseSGF('(;B[bb])').match,'导入'),/quota/);
  assert.equal(raw,before);
});

test('自由摆棋复制局面和劫禁，摆子、试下、换盘与撤销都不修改原棋谱', () => {
  const original = new GoEngine(9);
  for (const [point] of parseSGF(ko+')').match.lines[0].moves) original.play(point>>5,point%32);
  const saved = original.clone();
  const box = sandbox(original);
  assert.equal(box.canUndo,false);
  assert.match(box.play(2,2).reason,/劫/);
  assert.equal(box.canUndo,false);
  box.turn(BLACK);
  assert.equal(box.game.ko,null);
  box.undo();
  assert.deepEqual(box.game,original);
  box.reset(13);
  box.put(0,0,WHITE);
  box.put(1,0,BLACK);
  box.put(0,1,BLACK);
  assert.match(box.warning(),/已经没气/);
  assert.equal(box.play(5,5).ok,false);
  box.put(0,1,0);
  assert.equal(box.warning(),'');
  assert.deepEqual(box.play(0,1).captured,[[0,0]]);
  assert.equal(box.game.turn,WHITE);
  box.undo();
  assert.equal(box.game.board[0][0],WHITE);
  assert.equal(box.game.turn,BLACK);
  box.load(original);
  assert.deepEqual(box.game,saved);
  box.undo();
  assert.equal(box.game.size,13);
  assert.deepEqual(original,saved);
});

test('终局仍可在副本上继续试下，AI 推荐遵守当前棋盘与行棋方', () => {
  const game = new GoEngine(9);
  game.play(0,0);
  game.pass();
  game.pass();
  const box = sandbox(game);
  assert.equal(box.game.turn,WHITE);
  assert.equal(box.game.over,false);
  const [choice] = core.analyzePosition(box.game,5,3);
  assert.equal(box.play(choice.r,choice.c).ok,true);
  assert.equal(box.game.board[choice.r][choice.c],WHITE);
  assert.equal(game.over,true);
  assert.equal(game.board[choice.r][choice.c],0);
});
