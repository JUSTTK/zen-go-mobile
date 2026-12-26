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
