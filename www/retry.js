// Keep practice completely separate from the active branches. The saved deck
// contains move prefixes rather than snapshots or executable feedback.
function setupRetry({$, core, GoBoardRenderer, progress, save, openModal, closeModal, sound, toast}) {
  const {GoEngine,BLACK,coordStr,evaluateMoveCandidate,buildTeachingExplanation} = core;
  const deck = progress.retry = Array.isArray(progress.retry) ? progress.retry.slice(0,24) : [];
  const canvas = $('retryCanvas');
  let card, game, answer, trial, revealed;
  const renderer = new GoBoardRenderer(canvas,() => game.size);
  const code = m => m.pass ? -1 : m.r*32 + m.c;
  const point = number => ({r:number>>5,c:number%32});
  const name = number => number < 0 ? '停手' : coordStr(number>>5,number%32,game.size);
  const same = (a,b) => a.size === b.size && a.original === b.original && a.prefix.join() === b.prefix.join();

  function updateButton() {
    $('retrySaved').hidden = !deck.length;
    $('retrySaved').textContent = '关键手训练 · ' + deck.length + ' 题';
    $('retryNext').disabled = deck.length < 2;
  }
  function makeCard(size,moves,turn) {
    if (!turn || (turn.kind === 'loss' && !turn.fix)) return;
    const target = turn.fix || turn.move;
    if (target.pass) return;
    return {size,prefix:moves.slice(0,turn.step-1).map(code),original:code(turn.move),
      answer:code(target),hint:turn.fixText || '',attempts:0,hits:0};
  }
  function remember(cards) {
    for (const next of cards.filter(Boolean)) {
      const old = deck.findIndex(item => same(item,next));
      if (old >= 0) {
        const saved = deck.splice(old,1)[0];
        next.attempts = saved.attempts;
        next.hits = saved.hits;
        next.last = saved.last;
      }
      deck.unshift(next);
    }
    deck.splice(24);
    updateButton();
    save();
  }
  function paint() {
    if (!canvas.clientWidth || !game) return;
    renderer.resize();
    const board = game.clone();
    if (trial) board.play(trial.r,trial.c);
    renderer.render(board,{highlight:revealed && (!trial || code(trial)!==card.answer) ? answer : null});
  }
  function clear() {
    trial = null;
    revealed = false;
    renderer.group = renderer.cursor = null;
    $('retryFeedback').textContent = '想一想对手会怎么回应，再点棋盘试一手。原局不会改变。';
    $('retryReveal').textContent = '看参考走法';
    $('retryReveal').disabled = false;
    $('retryAgain').disabled = true;
    paint();
  }
  function start(next) {
    if (!next) return;
    const board = new GoEngine(next.size);
    for (const key of next.prefix) {
      const result = key === -1 ? board.pass() : board.play(key>>5,key%32);
      if (!result.ok) return toast('无法还原这道题，请试试其他对局。');
    }
    answer = point(next.answer);
    if (!board.isLegal(answer.r,answer.c).ok) return toast('这道题的参考走法不可用。');
    game = board;
    card = next;
    $('retryTitle').textContent = '第 ' + (next.prefix.length+1) + ' 手 · 你执' + (game.turn === BLACK ? '黑' : '白');
    if ($('modalReview').classList.contains('show')) closeModal('modalReview');
    if (!$('modalRetry').classList.contains('show')) openModal('modalRetry');
    clear();
  }
  function describe(m) {
    const info = evaluateMoveCandidate(game,m.r,m.c);
    return buildTeachingExplanation(info,game.turn,game.size,'beginner').text;
  }
  function reveal() {
    const exact = trial && code(trial) === card.answer;
    let message = trial ? (exact ? '和参考走法一致。' : '你试了 ' + name(code(trial)) + '。') + describe(trial) : '';
    if (!exact) message += ' ' + (card.hint || '参考走法是 ' + name(card.answer) + '。' + describe(answer));
    if (card.original !== card.answer) message += ' 实战选择了 ' + name(card.original) + '。';
    $('retryFeedback').textContent = message;
    $('retryReveal').textContent = trial ? '只看参考图' : '已显示参考';
    $('retryReveal').disabled = !trial;
    $('retryAgain').disabled = false;
    revealed = true;
    paint();
  }
  canvas.onclick = e => {
    const pt = renderer.pointFromEvent(e);
    if (!pt) return;
    const check = game.isLegal(pt.r,pt.c);
    if (!check.ok) return toast(check.reason);
    trial = pt;
    if (!revealed) {
      card.attempts++;
      if (code(pt) === card.answer) card.hits++;
      card.last = Date.now();
      save();
    }
    sound(pt.r,pt.c,game.size,check.captured?.length || 0);
    reveal();
  };
  $('retryReveal').onclick = () => { trial = null; reveal(); };
  $('retryAgain').onclick = clear;
  $('retryNext').onclick = () => start(deck[(deck.indexOf(card)+1)%deck.length]);
  $('retrySaved').onclick = () => {
    // Unseen positions first, then prioritize infrequently matched solutions.
    const rate = item => item.attempts ? item.hits/item.attempts : -1;
    start(deck.slice().sort((a,b) => rate(a)-rate(b) || (a.last||0)-(b.last||0))[0]);
  };
  window.addEventListener('resize',paint);
  updateButton();
  return {makeCard,remember,start};
}
