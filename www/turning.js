// Shared by live reviews and projected lines. Keep the factory self-contained
// so the analysis worker can load it from its source, even offline.
function createTurning(core) {
  'use strict';
  const {BLACK,WHITE,coordStr,analyzePosition} = core;
  const at = (m,n) => coordStr(m.r,m.c,n);
  const same = (a,b) => a.r === b.r && a.c === b.c;
  const play = (board,m) => m.pass ? board.pass() : board.play(m.r,m.c);
  // Use the same estimator on both sides of an exchange. In particular,
  // switching to final scoring on a pass must not create a turning point.
  const score = (board,color) => board.estimateTerritory(false).diff * (color === BLACK ? 1 : -1);
  const margin = d => !d ? '持平' : (d > 0 ? '领先 ' : '落后 ') + Math.abs(d) + ' 目';

  // The last liberty can already be a dead end. Look back up to three
  // turns for a point where this very chain could still reach open space.
  function reinforce(game,moves,event) {
    const prior = game.clone(), turns = [];
    for (let i=0; i<event.step; i++) {
      if (i >= event.step-7 && (event.step-i)%2 === 1) {
        turns.push({board:prior.clone(),step:i+1,move:moves[i]});
      }
      play(prior,moves[i]);
    }
    for (const {board,step,move} of turns.reverse()) {
      const seen = new Set(), color = board.turn, n = board.size;
      const next = board.clone();
      play(next,move);
      let best;
      for (const [r,c] of event.losses) {
        if (board.board[r][c] !== color || seen.has(r*32+c)) continue;
        // Ignore later additions to the chain and stones played after a ko.
        if (moves.slice(step-1,event.step).some(m => same(m,{r,c}))) continue;
        const group = board.getGroup(r,c);
        for (const [y,x] of group.stones) seen.add(y*32+x);
        if (group.liberties.size > 2 || next.getGroup(r,c).liberties.size >= 3) continue;
        for (const key of group.liberties) {
          const fix = {r:key>>5,c:key%32,color};
          if (same(fix,move)) continue;
          const m = board.isLegal(fix.r,fix.c);
          if (!m.ok || m.selfLiberties < 3) continue;
          const rank = group.stones.length*5 + Math.min(5,m.selfLiberties);
          if (!best || rank > best.rank) {
            const fixText = '先走 ' + at(fix,n) + '，' + coordStr(r,c,n) + ' 这块棋就能从 ' +
              group.liberties.size + ' 口气增至 ' + m.selfLiberties + ' 口气。';
            best = {fix,fixText,rank};
          }
        }
      }
      if (best) return {step,move,before:score(board,color),...best};
    }
    return null;
  }

  // Prefer a concrete escape for the very stones that disappeared. A move
  // elsewhere that happens to save a different group isn't a rescue here.
  function remedy(board,event) {
    const {move,losses,taken,after} = event, color = board.turn, n = board.size;
    const targets = losses.filter(([r,c]) => board.board[r][c] === color);
    const choices = analyzePosition(board,4,5).filter(m =>
      !same(m,move) && !m.danger && m.selfLibs > 1 && !m.tags.includes('fill_eye'));
    for (const m of choices) {
      const child = board.clone();
      child.play(m.r,m.c);
      const fix = {r:m.r,c:m.c,color};
      for (const [r,c] of targets) {
        const air = child.getGroup(r,c).liberties.size;
        if (air <= board.getGroup(r,c).liberties.size) continue;
        const how = m.capturesCount ? '先提掉 ' + m.capturesCount + ' 子，' : '';
        return {fix,fixText:'改走 ' + at(m,n) + '，' + how + coordStr(r,c,n) + ' 这块棋就有 ' + air + ' 口气。'};
      }
      if (m.capturesCount > taken) {
        return {fix,fixText:'试走 ' + at(m,n) + '，先提掉对方 ' + m.capturesCount + ' 子，减少损失。'};
      }
    }
    // Without a clear tactical rescue, only suggest an alternative if a
    // concrete reply still leaves a measurably better position.
    if (!event.settled || !event.reply) return null;
    for (const m of choices.slice(0,2)) {
      const child = board.clone();
      child.play(m.r,m.c);
      const [response] = analyzePosition(child,3,1);
      if (!response) continue;
      child.play(response.r,response.c);
      const result = score(child,color);
      if (result < after + 2) continue;
      return {fix:{r:m.r,c:m.c,color},fixText:'试走 ' + at(m,n) + '。若对方应在 ' + at(response,n) +
        '，估算你会' + margin(result) + '。'};
    }
    return null;
  }

  function highlights(game,moves,playerColor = game.turn,limit = 3) {
    if (playerColor !== BLACK && playerColor !== WHITE) return [];
    const board = game.clone(), n = board.size, events = [];
    let count = 0;
    for (const row of board.board) for (const stone of row) if (stone) count++;
    let before = score(board,playerColor);
    // Compare positions at the same point in each exchange. Attribute an
    // opponent's capture to the last move the learner can actually change.
    for (let i=0; i<moves.length;) {
      const step = i+1, move = moves[i];
      const mine = board.turn === playerColor;
      const settled = count >= Math.max(n*2,n*n*.15);
      let taken = 0, losses = [], reply, ko = false;
      do {
        const m = moves[i++];
        if (!m || (m.color != null && m.color !== board.turn)) return [];
        const own = board.turn === playerColor;
        const result = play(board,m);
        if (!result.ok) return [];
        if (board.ko) ko = true;
        const captured = result.captured || [];
        if (own) taken = captured.length;
        else { reply = m; losses = captured; }
        if (!m.pass) count += 1-captured.length;
      } while (board.turn !== playerColor && i < moves.length);
      const after = score(board,playerColor);
      events.push({step,move,mine,reply,before,after,settled,taken,losses,ko});
      before = after;
    }

    const ranked = [];
    for (let i=0; i<events.length; i++) {
      const e = events[i], next = events[i+1];
      const net = e.taken-e.losses.length;
      // Don't teach a profitable sacrifice as a blunder, or score a
      // temporary one-stone ko exchange as a decisive turn.
      if ((net < 0 && next?.taken >= -net) || (e.ko && Math.abs(net) <= 1)) continue;
      const swing = e.after-e.before;
      const held = !next || Math.sign(swing)*(next.after-e.before) >= Math.abs(swing)*.55;
      const reliable = e.settled && held && e.mine && !!e.reply;
      const flip = reliable && e.before*e.after < 0 && Math.min(Math.abs(e.before),Math.abs(e.after)) >= 1.5;
      if (!net && (!reliable || Math.abs(swing) < (flip ? 4 : 6))) continue;
      const gain = (reliable && Math.abs(swing) >= 4 ? swing : net) > 0;
      const weight = (flip ? 14 : 0) + (reliable ? Math.abs(swing) : 0) +
        Math.abs(net)*3 + (e.mine && !gain ? 2 : 0);
      if (weight > 0) ranked.push({...e,gain,held,weight});
    }
    ranked.sort((a,b) => b.weight-a.weight);
    const results = [];
    for (const candidate of ranked) {
      if (results.length >= limit) break;
      if (results.some(turn => Math.abs(turn.effectStep-candidate.step) < 2)) continue;
      const turn = describe(game,moves,candidate);
      if (!results.some(other => other.step <= turn.effectStep && turn.step <= other.effectStep)) {
        results.push(turn);
      }
    }
    return results;
  }

  function describe(game,moves,best) {
    const n = game.size;
    const {mine,reply,taken,losses,settled,gain,after} = best;
    let alternative = null;
    if (mine && !gain) {
      if (losses.length) alternative = reinforce(game,moves,best);
      if (!alternative) {
        const prior = game.clone();
        for (let i=0; i<best.step-1; i++) play(prior,moves[i]);
        alternative = remedy(prior,best);
      }
    }
    const {step,move,before:start} = alternative?.step ? alternative : best;
    const earlier = step < best.step;
    // A local capture and a global lead can point in different directions.
    // In that case teach just the visible exchange.
    const trend = settled && best.held && (gain ? after > start : after < start);
    const flip = trend && start*after < 0;
    const effectStep = best.step + (mine && reply ? 1 : 0);
    const action = m => m.pass ? '停了一手' : '走 ' + at(m,n);
    const phrases = [];
    if (mine) phrases.push('你' + action(move) + (taken && !earlier ? ' 提掉 ' + taken + ' 子' : ''));
    if (reply) phrases.push((earlier ? (effectStep-step) + ' 手后' : '') + '对方' + action(reply) + (losses.length ? ' 提掉 ' + losses.length + ' 子' : ''));
    let detail = phrases.join('，') + '。';
    if (trend) {
      detail += '盘面估算从' + margin(start) + '变为' + margin(after) + '。';
    }
    const title = flip ? (gain ? '从落后到领先' : '领先被反超') :
      gain ? (taken ? '抓住提子机会' : after > 0 ? '扩大优势' : '缩小差距') :
        losses.length ? '局部失守' : after > 0 ? '优势缩小' : '差距拉大';
    return {step,effectStep,move:{...move},kind:gain ? 'gain' : 'loss',title,detail,
      fix:alternative?.fix || null,fixText:alternative?.fixText || ''};
  }

  function review(game,moves,playerColor) {
    return highlights(game,moves,playerColor,1)[0] || null;
  }
  return {review,highlights};
}

if (typeof module !== 'undefined') module.exports = createTurning;
