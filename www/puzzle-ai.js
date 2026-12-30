// Tactical play after the learner leaves the recorded line. Only the location
// of the fight comes from the exercise. All replies use the live position.
function createPuzzleAI(core) {
  'use strict';
  const { evaluateMoveCandidate, BLACK, WHITE } = core;
  const square = (r,c) => r * 32 + c;

  function arena(game,item) {
    const vital = new Set(), route = new Set(), near = new Set();
    const eyes = item.topic === '做眼' || item.topic === '破眼';
    for (const line of item.solutions) {
      vital.add(square(...line[0]));
      for (const [r,c] of line) route.add(square(r,c));
    }
    for (const key of route) {
      const r = key >> 5, c = key % 32;
      for (let y=r-1; y<=r+1; y++) {
        for (let x=c-1; x<=c+1; x++) if (game.inBounds(y,x)) near.add(square(y,x));
      }
    }
    // Follow real chains as they extend, including the liberty at the far
    // end of a string. In eye problems the outside fence is just scaffolding.
    const points = new Set(near), urgent = new Set(), seen = new Set(), pairs = new Map();
    let shared = false;
    for (const [r,c] of [...item.black, ...item.white]) {
      const key = square(r,c);
      if (!game.board[r][c] || seen.has(key)) continue;
      const chain = game.getGroup(r,c);
      for (const [i,j] of chain.stones) seen.add(square(i,j));
      if (chain.liberties.size > 3) continue;
      if (item.topic === '对杀' && chain.liberties.size === 2) {
        const pair = [...chain.liberties].sort().join(',');
        if (pairs.get(pair) === 3-game.board[r][c]) shared = true;
        pairs.set(pair, game.board[r][c]);
      }
      for (const liberty of chain.liberties) {
        if (!eyes || near.has(liberty)) points.add(liberty);
        else if (chain.liberties.size === 1 && !game.captures[BLACK]) urgent.add(liberty);
      }
    }
    return {vital, route, near, points, urgent, eyes, shared};
  }

  function describe(m, color) {
    const n = m.capturesCount, air = m.selfLibs;
    if (m.tags.includes('ko')) return '提掉一子形成劫，对方不能马上提回。';
    if (m.snapback) {
      const {cost,gain} = m.snapback;
      return '先送吃。对方若一路提掉 ' + cost + ' 子，就能在原处反提 ' + gain + ' 子。';
    }
    if (n) {
      const effect = m.rescued ? '也给旁边被打吃的棋补了气。' :
        air === 1 ? '但自己也只剩一口气。' : '这块棋现在有 ' + air + ' 口气。';
      return '堵住最后一口气，提掉 ' + n + ' 子，' + effect;
    }
    if (air === 1) return '这块棋只剩一口气，对方下一手就能提掉。';
    if (m.eye) return '抢占' + m.eye.name + '的要点，' +
      (m.eye.owner === color ? '把空点分开做眼。' : '让对方难以把空点分成两只眼。');
    if (m.saved) return '从最后一口气接出，现在有 ' + air + ' 口气。' +
      (m.atari.length ? '还顺手打吃了对方。' : '');
    if (m.atari.length > 1) return '同时打吃 ' + m.atari.length + ' 处，对方很难全部照顾。';
    if (m.atari.length) return '紧住一口气，让对方 ' + m.atari[0][1] + ' 子只剩最后一口气。';
    if (m.friendlyChains > 1) return '把分开的棋连起来，共用 ' + air + ' 口气。';
    if (m.tags.includes('cut')) return '挡在两块棋之间，不让对方直接连上。';
    if (m.enemyLibs <= 3) return '挡住一条出路，对方这块棋还有 ' + m.enemyLibs + ' 口气。';
    if (m.friendlyChains) return '接到同伴身边，这一串棋现在有 ' + air + ' 口气。';
    return '先占住这里，新落的一子有 ' + air + ' 口气。';
  }

  function comment(game,item,r,c) {
    const move = evaluateMoveCandidate(game,r,c);
    if (!move) return game.isLegal(r,c).reason;
    if (!arena(game,item).points.has(square(r,c)) && !move.capturesCount && !move.saved && move.selfLibs > 1) {
      return '这一手离争夺的地方较远，留意对方会抢哪个点。';
    }
    return describe(move,game.turn);
  }

  // Ignore opening and side-extension bonuses. A local move must actually
  // change the liberties of a group, take a vital point, or cut a connection.
  function value(m) {
    if (!m || m.tags.includes('fill_eye')) return 0;
    if (m.eye) return 180;
    if (m.snapback) return 110 + (m.snapback.gain - m.snapback.cost) * 22;
    if (m.tags.includes('self_atari') && m.capturesCount <= m.selfSize) return 0;
    let score = 0;
    if (m.capturesCount) score += 88 + 31 * m.capturesCount + 14 * m.rescued;
    if (m.saved) score += 66 + 20 * m.saved + Math.min(5,m.selfLibs);
    if (m.atari.length) score += 26 + 7 * Math.min(5,m.atari[0][1]) + 25 * (m.atari.length-1);
    if (m.friendlyChains > 1) score += 15;
    if (m.tags.includes('cut')) score += 11;
    if (m.enemyLibs <= 2) score += 16;
    if (m.friendlyChains && m.previousLibs === 2 && m.selfLibs > 2) score += 7;
    return score;
  }

  function candidates(game,area) {
    const groups = new Map(), moves = [];
    for (const key of area.points) {
      const r = key >> 5, c = key % 32;
      if (game.board[r][c]) continue;
      const move = evaluateMoveCandidate(game,r,c,game.turn,groups);
      if (!move || move.tags.includes('fill_eye')) continue;
      if (move.tags.includes('self_atari') && move.capturesCount <= move.selfSize) continue;
      const own = value(move);
      const block = value(evaluateMoveCandidate(game,r,c,3-game.turn,groups));
      const center = area.vital.has(key);
      const inside = area.eyes && area.route.has(key) && move.enemyChains;
      if (!own && !block && !inside && (!center || game.captures[BLACK])) continue;
      const priority = center ? 29 : area.route.has(key) ? 10 : area.near.has(key) ? 4 : 0;
      const score = own + Math.min(block,145) * .38 + priority;
      moves.push({move, score});
    }
    return moves.sort((a,b) => b.score - a.score);
  }

  function passReason(game,area) {
    // Count only isolated eyes completely enclosed by a single connected
    // string. A diagonal connection or two shared liberties are not enough.
    if (area.eyes) {
      for (const key of area.vital) {
        const r = key >> 5, c = key % 32;
        if (!game.board[r][c]) continue;
        const chain = game.getGroup(r,c);
        const wall = new Set(chain.stones.map(([y,x]) => square(y,x)));
        const eyes = [...chain.liberties].filter(p =>
          game.neighbors(p >> 5,p % 32).every(([y,x]) => wall.has(square(y,x))));
        if (eyes.length >= 2) return '这块棋围出了两只独立的眼，外面一方无法直接填进去。';
      }
    }
    const choices = [...area.route].filter(key => !game.board[key >> 5][key % 32]);
    const legal = choices.map(key => game.isLegal(key >> 5,key % 32)).filter(move => move.ok);
    if (choices.length && !legal.length) return '争夺处剩下的空点现在都不能直接下。';
    if (legal.length && legal.every(m => m.selfLiberties === 1)) {
      return '在这里多接一子也只剩一口气，对方还能提。';
    }
    return '局部暂时没有找到合适的落点。';
  }

  function pick(game,item,color) {
    if (game.over || game.turn !== color) return {pass:true, note:'当前不能行棋。'};
    const area = arena(game,item);
    const list = candidates(game,area);
    if (area.shared && !list.some(({move}) => move.capturesCount || move.saved || move.snapback)) {
      return {pass:true, note:'两块棋只剩同样的两口气，先填可能让对方提掉整块棋。'};
    }
    if (!list.length && area.urgent.size) {
      // An enclosed point may be illegal. Check the adjacent boundary for a
      // real capture or rescue before passing; never extend the outer fence.
      for (const key of area.urgent) {
        const move = evaluateMoveCandidate(game,key >> 5,key % 32);
        if (move && (move.capturesCount || move.saved) && value(move)) {
          list.push({move, score:value(move)});
        }
      }
      list.sort((a,b) => b.score - a.score);
    }
    let best, bestScore = -Infinity;
    for (const {move,score} of list.slice(0,6)) {
      if (score <= bestScore) break;
      const after = game.clone();
      after.play(move.r,move.c);
      // Check the strongest immediate counter, including a counter-capture
      // elsewhere on the same chain. A forced loss is not a free capture.
      const counter = candidates(after,arena(after,item))[0]?.move;
      // A ladder forces the other side to run. A verified snapback even
      // welcomes the immediate capture of the sacrificial stone.
      const forced = move.atari.length && counter?.saved && !counter.capturesCount;
      const sacrifice = move.snapback && counter?.capturesCount &&
        square(counter.r,counter.c) === move.lastLiberty;
      const result = score - value(counter) * (sacrifice ? 0 : forced ? .35 : .55);
      if (result > bestScore) {
        best = move;
        bestScore = result;
      }
    }
    if (!best) return {pass:true, note:passReason(game,area)};
    return {r:best.r,c:best.c,note:describe(best,color)};
  }

  // Only closed problems built by eyes() have a known boundary. Read every
  // local defense (including tenuki) before claiming a forced capture. A ko,
  // depth cutoff or exhausted budget is unresolved, never a negative verdict.
  function readEnclosure(game,item) {
    const owner = item.topic === '做眼' ? BLACK : WHITE;
    const [r,c] = owner === BLACK ? item.black[0] : item.white[0];
    const space = item.space;
    let budget = 420;
    const memo = new Map();
    function search(board,depth) {
      if (board.board[r][c] !== owner) return 'dead';
      if (!depth || budget-- <= 0 || board.ko || board.over) return null;
      const key = [board.turn,depth,...space.map(([i,j]) => board.board[i][j])].join('');
      if (memo.has(key)) return memo.get(key);
      const group = board.getGroup(r,c);
      const wall = new Set(group.stones.map(p => square(...p)));
      const liberties = [...group.liberties];
      const eyes = liberties.filter(k =>
        board.neighbors(k >> 5,k % 32).every(p => wall.has(square(...p))));
      if (eyes.length >= 2) return 'alive';
      const defender = board.turn === owner;
      const desired = defender ? 'alive' : 'dead';
      let result = defender ? 'dead' : null;
      for (const pos of defender ? [...space,null] : space) {
        if (pos && board.board[pos[0]][pos[1]]) continue;
        const next = board.clone();
        if (!(pos ? next.play(...pos) : next.pass()).ok) continue;
        const verdict = search(next,depth-1);
        if (verdict === desired) {
          result = desired;
          break;
        }
        if (!verdict) result = null;
      }
      memo.set(key,result);
      return result;
    }
    return search(game,12);
  }

  // Score only explicit tasks. A legal variation that the reader cannot
  // settle remains playable without adding a mistake to the learner's record.
  function judge(game,item,r,c) {
    const unknown = {type:'unknown',note:comment(game,item,r,c)};
    const next = game.clone();
    const result = next.play(r,c);
    if (!result.ok || game.turn !== BLACK) return unknown;
    const success = note => ({type:'success',note});
    const miss = note => ({type:'miss',note});
    const rule = item.rule;
    if (rule) {
      const {kind,targets,count} = rule;
      if (kind === 'capture') {
        const n = result.captured.length;
        return n >= count ? success('一手提了 ' + n + ' 子，达成目标。') :
          miss((n ? '这手只提了 ' + n + ' 子。' : '这手没有提子。') + '试着一手提走 ' + count + ' 子。');
      }
      const group = next.getGroup(...targets[0]);
      const air = group.liberties.size;
      if (kind === 'air') return air >= count ?
        success('原来的黑棋现在有 ' + air + ' 口气，这个方向也可以。') :
        miss('原来的黑棋有 ' + air + ' 口气。目标是 ' + count + ' 口。');
      if (kind === 'atari') return air === 1 ?
        success('白棋只剩一口气，从这一边打吃也对。') :
        miss('白棋还有 ' + air + ' 口气，找一个紧挨白棋的空点。');
      if (kind === 'connect') {
        const joined = targets.every(([i,j]) => group.stones.some(([y,x]) => i === y && j === x));
        if (!joined) return miss('黑棋还分成几块。要沿着横线或竖线连起来。');
        return air >= count ? success('黑棋已经连成一块，共有 ' + air + ' 口气。') :
          miss('连上了，但只有 ' + air + ' 口气。再找一条出路。');
      }
      if (kind === 'net' && game.board[item.white[0][0]][item.white[0][1]] === WHITE &&
          game.getGroup(...targets[0]).liberties.size === 2 && air === 1) {
        return miss('这是直接打吃。这题练“枷”，先留给白棋两口气，在外面堵住两条路。');
      }
    }
    if (item.space) {
      const defend = item.topic === '做眼';
      const reading = readEnclosure(next,item);
      if (reading === (defend ? 'dead' : 'alive')) return miss(defend ?
        '在这片空地里，白棋能继续紧气，最后提掉这块黑棋。' :
        '白棋还能隔出两只眼。想想它下一手会抢哪里。');
      // A longer task (e.g. sacrifice three stones then capture) cannot be
      // marked complete merely because the opponent's group can be killed.
      if (reading && item.solutions[0].length === 1) return success(defend ?
        '同一块黑棋围住了两只独立的眼。' : '局部推演中，白棋怎样补也挡不住黑棋提走整块。');
    }
    return unknown;
  }

  function hint(game,item) {
    // On the untouched board, honor constraints such as "do not give atari".
    // Once play has diverged, calculate from the new position instead.
    if (item.rule && game.turn === BLACK && !game.lastMove && !game.over) {
      const [r,c] = item.solutions[0][0];
      if (game.isLegal(r,c).ok) return {r,c,note:item.hints[0]};
    }
    return pick(game,item,BLACK);
  }

  return {
    reply:(game,item) => pick(game,item,WHITE),
    hint, judge, comment
  };
}

if (typeof module !== 'undefined') module.exports = createPuzzleAI;
