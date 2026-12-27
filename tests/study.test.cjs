const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = file => readFileSync(join(__dirname, '..', 'www', file), 'utf8');
const window = {};
runInNewContext(source('puzzles.js'), { window });
const puzzles = window.ZEN_PUZZLES;
const daily = runInNewContext(source('study.js') + '\ndailyPractice');
const date = new Date(2026, 11, 31, 23, 59);
const lookup = id => puzzles.find(p => p.id === id);
const { GoEngine, coordStr } = require('../www/engine.js');

test('每日练习先复习错题，再选不同主题的新题', () => {
  const wrong = puzzles.find(p => p.tier === '初级').id;
  const set = daily(puzzles,{wrongPuzzles:[wrong]},date);
  assert.equal(set.ids[0], wrong);
  assert.equal(new Set(set.ids).size,3);
  assert.equal(new Set(set.ids.map(id => lookup(id).topic)).size,3);
  assert.equal(lookup(set.ids[1]).tier,'启蒙');
  assert.equal(lookup(set.ids[2]).tier,'初级');
});

test('同一天重开保留题序和进度，按本地日期跨年后重新选题', () => {
  const progress = {};
  progress.daily = daily(puzzles,progress,date);
  const solved = progress.daily.ids[0];
  progress.solvedPuzzles = [solved];
  progress.daily.done.push(solved);
  const loaded = JSON.parse(JSON.stringify(progress));
  assert.equal(daily(puzzles,loaded,date),loaded.daily);
  const next = daily(puzzles,loaded,new Date(2027,0,1,0,1));
  assert.equal(next.day,20270101);
  assert.equal(next.done.length,0);
  assert.ok(!next.ids.includes(solved));
  assert.equal(loaded.daily.done.length,1);
});

test('题库接近完成时覆盖剩下的新题，全部做完后仍可复习三道不同的题', () => {
  const left = [puzzles[0].id, puzzles.at(-1).id];
  const solvedPuzzles = puzzles.map(p => p.id).filter(id => !left.includes(id));
  const selection = daily(puzzles,{solvedPuzzles},date);
  for (const id of left) assert.ok(selection.ids.includes(id));
  const review = daily(puzzles,{solvedPuzzles:solvedPuzzles.concat(left)},date);
  assert.equal(new Set(review.ids).size,3);
  assert.ok(review.ids.every(lookup));
});

// Exercise the actual click handlers and timers without relying on a browser.
// Use the real rule engine and a predictable reply so these tests cover the
// study flow independently of tactical move ordering.
function practice(id, white = {r:4,c:5,note:'接出白子。'}) {
  const noop = () => {};
  const element = () => ({
    value:'',style:{},clientWidth:320,
    classList:{add:noop,remove:noop,toggle:noop},
    append:noop,add:noop,before:noop,setAttribute:noop,replaceChildren:noop,insertAdjacentHTML:noop,
    querySelector:noop,querySelectorAll:() => []
  });
  const elements = {};
  const $ = key => elements[key] ||= element();
  const timers = new Set();
  const tab = {ZEN_PUZZLES:puzzles,addEventListener:noop};
  runInNewContext(source('lessons.js'),{window:tab});
  const setupStudy = runInNewContext(source('study.js') + '\nsetupStudy',{
    window:tab, goIcon:() => '',Option:class {},matchMedia:() => ({matches:false}),
    document:{createElement:element,addEventListener:noop,querySelectorAll:() => []},
    setTimeout(fn) { timers.add(fn); return fn; },clearTimeout:fn => timers.delete(fn)
  });
  const progress = {lastPuzzle:id,solvedPuzzles:[],wrongPuzzles:[],doneLessons:[],viewedPuzzles:[],favorites:[]};
  class Renderer {
    constructor(canvas) { this.canvas = canvas; }
    render(board,opts) { Object.assign(this.canvas,{board,...opts}); }
    pointFromEvent(point) { return point; }
    resize() {}
    animateMove() {}
  }
  const puzzleAI = {
    comment() { return '黑棋试下。'; },
    reply(game) { assert.equal(game.turn,2); return white; },
    hint(game) { assert.equal(game.turn,1); return {r:4,c:6,note:'从右边挡住。'}; }
  };
  setupStudy({$, GoEngine, GoBoardRenderer:Renderer, coordStr, progress, puzzleAI,
    save:noop,sound:noop,cue:noop,toast:noop,revealFeedback:noop});
  return {
    $,progress,board:() => $('tsumegoCanvas').board,
    play:(r,c) => $('tsumegoCanvas').onclick({r,c}),
    reply() { assert.equal(timers.size,1); const [fn] = timers; timers.delete(fn); fn(); },
    idle() { assert.equal(timers.size,0); }
  };
}

test('题解外的合法着法真实落盘，白棋应手后能看当前提示、悔棋并返回原题', () => {
  const {$,play,board,progress,reply} = practice('p1');
  play(0,0);
  assert.equal(board().board[0][0],1);
  assert.equal($('pzSandbox').hidden,false);
  reply();
  assert.equal(board().board[4][5],2);
  assert.match($('pzFeedback').textContent,/白 F5/);
  $('btnPzHint').onclick();
  $('btnPzHint').onclick();
  assert.equal($('tsumegoCanvas').highlight.c,6);
  play(4,6);
  $('btnPzUndo').onclick();
  assert.equal(board().board[4][6],0);
  assert.equal(board().board[4][5],2);
  $('btnPzReturn').onclick();
  assert.equal(board().board[0][0],0);
  assert.equal(board().board[4][5],0);
  assert.equal(progress.solvedPuzzles.length,0);
  assert.deepEqual(progress.wrongPuzzles,['p1']);
  play(4,5);
  assert.deepEqual(progress.solvedPuzzles,['p1']);
  assert.equal(progress.wrongPuzzles.length,0);
});

test('主动试下走到题解点也交由 AI 应对，悔棋仍可试下，返回后才能计入通关', () => {
  const {$,play,board,progress,reply} = practice('p1',{pass:true,note:'停手。'});
  assert.equal($('btnExplore').hidden,false);
  $('btnExplore').onclick();
  assert.ok($('btnPzUndo').disabled);
  play(4,5);
  reply();
  assert.equal(board().captures[1],1);
  assert.equal(board().turn,1);
  $('btnPzUndo').onclick();
  assert.equal(board().captures[1],0);
  assert.ok(!$('pzSandbox').hidden);
  play(0,0);
  reply();
  $('btnPzReturn').onclick();
  assert.equal(board().board[0][0],0);
  assert.equal(progress.solvedPuzzles.length,0);
  assert.equal(progress.wrongPuzzles.length,0);
  play(4,5);
  assert.deepEqual(progress.solvedPuzzles,['p1']);
});

test('从中途分支回到白棋刚应完的位置，只有完成剩余正解才计进度', () => {
  const {$,play,board,progress,reply,idle} = practice('p2',{pass:true,note:'停手。'});
  play(4,4);
  reply();
  assert.equal(board().board[3][3],2);
  play(0,0);
  reply();
  play(5,5);
  reply();
  assert.equal(board().captures[1],1);
  assert.equal(progress.solvedPuzzles.length,0);
  $('btnPzPass').onclick();
  assert.ok(board().over);
  idle();
  $('btnPzReturn').onclick();
  assert.equal(board().captures[1],0);
  assert.equal(board().board[3][3],2);
  assert.equal(board().turn,1);
  play(5,5);
  assert.deepEqual(progress.solvedPuzzles,['p2']);
  $('btnPzHint').onclick();
  reply();
  $('btnPzReturn').onclick();
  assert.match($('pzFeedback').textContent,/答对/);
  assert.equal(progress.wrongPuzzles.length,0);
});

test('AI 应手前可悔棋、换题或看演示，旧应手取消，演示后继续下也不算通关', () => {
  const {$,play,progress,reply,idle} = practice('p1',{pass:true,note:'停手。'});
  play(0,0);
  $('btnPzUndo').onclick();
  idle();
  play(0,0);
  $('btnPzAnswer').onclick();
  idle();
  $('btnPzUndo').onclick();
  reply();
  $('btnPzReturn').onclick();
  assert.match($('pzFeedback').textContent,/示范/);
  $('btnPzRetry').onclick();
  play(0,0);
  $('btnPzNext').onclick();
  idle();
  assert.ok($('pzSandbox').hidden);
  assert.equal(progress.solvedPuzzles.length,0);
});

test('即时回提仍受劫禁限制，从自由试下返回时恢复禁着点和提子数', () => {
  const {$,play,board,progress,reply,idle} = practice('p64',{pass:true,note:'停手。'});
  play(3,4);
  reply();
  play(2,0);
  reply();
  const original = board().clone();
  assert.deepEqual(original.ko,{r:3,c:4});
  play(3,4);
  assert.match($('pzFeedback').textContent,/劫/);
  assert.ok($('pzSandbox').hidden);
  idle();
  play(0,8);
  reply();
  assert.equal(board().ko,null);
  $('btnPzReturn').onclick();
  assert.deepEqual(board(),original);
  assert.equal(progress.solvedPuzzles.length,0);
});
