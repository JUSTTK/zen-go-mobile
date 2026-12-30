const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const core = require('../www/engine.js');
const source = file => readFileSync(join(__dirname,'..','www',file),'utf8');

test('重练只改练习棋盘，重复复盘不清除成绩，查看参考答案不计正确', () => {
  const elements = {};
  const $ = key => elements[key] ||= {clientWidth:320,classList:{contains:()=>false}};
  class Renderer {
    pointFromEvent(e) { return e; }
    resize() {}
    render(board,opts) { Object.assign($('retryCanvas'),{board,...opts}); }
  }
  const setup = runInNewContext(source('retry.js')+'\nsetupRetry',{window:{addEventListener(){}}});
  const progress = {};
  const noop = () => {};
  const retry = setup({$,core,GoBoardRenderer:Renderer,progress,save:noop,openModal:noop,
    closeModal:noop,sound:noop,toast:assert.fail});
  const moves = 'C7 G7 C3 G3 F5 E7 C5 E3 D6 D7 B4 D5 D4 E5 E4 E6 C6 D3 F3 F8 D2 E2 F2 C2 E1'
    .split(' ').map(([x,y],i)=>({r:9-Number(y),c:core.COLS.indexOf(x),color:i%2+1}));
  const record = structuredClone(moves);
  const turn = require('../www/turning.js')(core).review(new core.GoEngine(9),moves,core.WHITE);
  const card = retry.makeCard(9,moves,turn);
  retry.remember([card]);
  retry.start(card);
  const canvas = $('retryCanvas');
  const start = canvas.board.clone();
  assert.equal(canvas.highlight,null);
  assert.equal(start.turn,core.WHITE);
  assert.equal(start.board[turn.move.r][turn.move.c],0);
  canvas.onclick(turn.move);
  assert.equal(canvas.board.board[turn.move.r][turn.move.c],core.WHITE);
  assert.equal(card.attempts,1);
  assert.equal(card.hits,0);
  assert.match($('retryFeedback').textContent,/E2/);
  $('retryAgain').onclick();
  assert.deepEqual(canvas.board,start);
  canvas.onclick(turn.fix);
  assert.equal(card.hits,1);
  $('retryAgain').onclick();
  $('retryReveal').onclick();
  assert.equal(card.attempts,2);
  retry.remember([retry.makeCard(9,moves,turn)]);
  assert.equal(progress.retry.length,1);
  assert.equal(progress.retry[0].hits,1);
  assert.deepEqual(moves,record);
});

test('双指捏合和单指拖动均不产生落子，放大后点按只触发一次', () => {
  const events = {}, clicks = [];
  const canvas = {classList:{toggle(){}},style:{},setPointerCapture(){},
    parentElement:{clientWidth:300,getBoundingClientRect:()=>({left:20,top:90})},
    addEventListener(type,fn) { events[type]=fn; },
    dispatchEvent(e) { clicks.push(e); }};
  const button = {setAttribute(){}};
  class MouseEvent {
    constructor(type,init) { Object.assign(this,{type},init); }
  }
  const setup = runInNewContext(source('board-tools.js')+'\nsetupBoardZoom',{MouseEvent});
  const zoom = setup(canvas,button,()=>{});
  const fire = (type,pointerId,clientX,clientY=200) => events[type]({type,pointerId,clientX,clientY,
    button:0,stopImmediatePropagation(){}});
  zoom.enable(true);
  fire('pointerdown',1,120);
  fire('pointerdown',2,220);
  fire('pointermove',1,70);
  fire('pointermove',2,270);
  assert.match(canvas.style.transform,/scale\(2\)/);
  fire('pointerup',2,270);
  fire('pointerup',1,70);
  fire('pointerdown',3,70);
  fire('pointermove',3,170);
  fire('pointerup',3,170);
  assert.equal(clicks.length,0);
  fire('pointerdown',4,121);
  fire('pointerup',4,121);
  assert.equal(clicks.length,1);
  assert.equal(clicks[0].clientX,121);
  let suppressed = false;
  events.click({detail:1,stopImmediatePropagation(){suppressed=true;}});
  assert.ok(suppressed);
  button.onclick();
  assert.equal(canvas.style.transform,'');
  zoom.enable(false);
  assert.ok(button.hidden);
});
