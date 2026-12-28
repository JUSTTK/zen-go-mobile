const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const core = require('../www/engine.js');
const createGoTutor = require('../www/tutor.js');
const createTurning = require('../www/turning.js');

function service(Worker, tutor) {
  const read = name => readFileSync(join(__dirname, '..', 'www', name), 'utf8');
  const factory = runInNewContext(read('engine.js') + '\n' + read('analysis.js') + '\ncreateAnalysis', {
    setTimeout, clearTimeout, Worker, window:{Worker}, Blob,
    URL:{createObjectURL:blob => blob, revokeObjectURL:() => {}}
  });
  return factory(core,tutor,tutor && createTurning);
}

test('离线 Worker 脚本可独立执行，返回与同一局面本地分析一致的变化', async () => {
  let runs = 0;
  class Worker {
    constructor(blob) {
      this.ready = blob.text().then(code => {
        const context = { postMessage:data => this.onmessage({data:structuredClone(data)}) };
        runInNewContext(code,context);
        return context.onmessage;
      });
    }
    async postMessage(message) {
      const receive = await this.ready;
      runs++;
      receive({data:structuredClone(message)});
    }
    terminate() {}
  }
  const ai = service(Worker);
  const game = new core.GoEngine(9);
  game.play(2,2);
  const expected = core.analyzePosition(game,5,3);
  const hints = await ai.run(game,5,true);
  assert.deepEqual(hints.map(h => h.pv),expected.map(h => h.pv));
  const move = await ai.run(game,5);
  assert.deepEqual([move.r,move.c],[expected[0].r,expected[0].c]);
  assert.equal(runs,2);
  assert.equal(game.turn,core.WHITE);
  ai.stop();

  const teacher = service(Worker,createGoTutor);
  const plan = await teacher.plan(game,{r:4,c:4});
  const moves = plan.moves.slice();
  assert.deepEqual([moves[0].r,moves[0].c,moves[0].color],[4,4,core.WHITE]);
  const result = await teacher.simulate(game,plan.moves,part => {
    moves.push(...part.moves);
    assert.equal(part.total,moves.length);
  });
  assert.equal(runs,4);
  assert.equal(result.total,moves.length);
  const copy = game.clone();
  for (const m of moves) {
    assert.equal(copy.turn,m.color);
    assert.ok((m.pass ? copy.pass() : copy.play(m.r,m.c)).ok);
  }
  assert.equal(copy.over,true);
  assert.equal(copy.estimateTerritory().diff,result.score.diff);
  assert.equal(game.board[4][4],core.EMPTY);
  const summaries = [];
  const comparison = await teacher.compare(game,plan,part => {
    if (part.summary) summaries.push(part.summary);
  });
  assert.equal(summaries.length,plan.options.length);
  assert.equal(summaries[0].score.diff,result.score.diff);
  assert.ok(summaries.some(summary=>summary.turning?.step > 0));
  assert.equal(comparison.winning,summaries[comparison.recommended].score.diff<0);
  teacher.stop();
});

test('无后台线程时可打断全局推演，下一次教学从当前局面重新计算',async () => {
  const teacher = service(undefined,createGoTutor);
  const game = new core.GoEngine(9);
  const plan = await teacher.plan(game);
  let parts = 0;
  const result = await teacher.simulate(game,plan.moves,() => {
    parts++;
    teacher.stop();
  });
  assert.equal(result,null);
  assert.equal(parts,1);
  assert.equal(game.turn,core.BLACK);
  game.play(4,4);
  const next = await teacher.plan(game);
  assert.equal(next.moves[0].color,core.WHITE);
  assert.equal(parts,1);
  const cancelled = await teacher.compare(game,next,part => {
    parts++;
    assert.equal(part.index,0);
    teacher.stop();
  });
  assert.equal(cancelled,null);
  assert.equal(parts,2);
});

test('悔棋或重开时取消分析，迟到的结果不会写进新局', async () => {
  const workers = [];
  class Worker {
    constructor() { workers.push(this); }
    postMessage() {}
    terminate() { this.closed = true; }
  }
  const ai = service(Worker);
  const pending = ai.run(new core.GoEngine(19),5,true);
  ai.stop();
  assert.equal(await pending,null);
  assert.ok(workers[0].closed);
  const next = ai.run(new core.GoEngine(9),2);
  workers[0].onmessage({data:{r:15,c:15}});
  workers[1].onmessage({data:{r:2,c:2}});
  assert.deepEqual(await next,{r:2,c:2});
  ai.stop();
});

test('浏览器无 Worker 或拒绝创建时仍可离线对弈，不引用后续落子', async () => {
  for (const Worker of [undefined,class { constructor(){ throw Error('unavailable'); } }]) {
    const game = new core.GoEngine();
    const ai = service(Worker);
    const original = ai.run(game,5,true);
    game.play(2,2);
    const hints = await original;
    assert.equal(hints[0].pv[0].color,core.BLACK);
    const cancelled = ai.run(game,3);
    ai.stop();
    assert.equal(await cancelled,null);
    const {r,c} = await ai.run(game,3);
    assert.ok(game.isLegal(r,c).ok);
  }
});
