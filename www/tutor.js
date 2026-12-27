// The worker embeds this factory directly, so keep the dependencies explicit.
function createGoTutor(core) {
  'use strict';
  const {BLACK, WHITE, coordStr, emptyCorners, evaluateMoveCandidate, analyzePosition} = core;
  const side = color => color === BLACK ? '黑棋' : '白棋';
  const point = (m,n) => coordStr(m.r,m.c,n);
  const liberty = (key,n) => coordStr(key >> 5, key % 32, n);
  const same = (a,b) => a.r === b.r && a.c === b.c;

  function region(r,c,n) {
    const band = n === 9 ? 3 : 4;
    const v = r < band ? '上' : r >= n-band ? '下' : '';
    const h = c < band ? '左' : c >= n-band ? '右' : '';
    if (h && v) return h + v + '角';
    return h || v ? (h || v) + '边' : '中间';
  }

  // Count captures as well so a big exchange cannot put the clock back.
  function stonesPlayed(game) {
    let count = game.captures[BLACK] + game.captures[WHITE];
    for (const row of game.board) for (const stone of row) if (stone) count++;
    return count;
  }

  function phase(n,played) {
    if (played < Math.max(n, n*n*.105)) return '布局';
    return played < n*n*.58 ? '中盘' : '收官';
  }

  // Inspect entire chains, including threatened stones away from the last move.
  function overview(game,stage,best) {
    const n = game.size;
    if (game.ko) return '刚发生打劫，不能马上在 ' + point(game.ko,n) + ' 提回。别处哪一手能让对方不得不应？';
    const seen = new Set(), weak = [];
    for (let r=0; r<n; r++) for (let c=0; c<n; c++) {
      const color = game.board[r][c];
      if (!color || seen.has(r*32+c)) continue;
      const {stones,liberties} = game.getGroup(r,c);
      for (const [i,j] of stones) seen.add(i*32+j);
      const old = weak[color];
      const air = liberties.size;
      if (air <= 2 && (!old || air < old.air || (air === old.air && stones.length > old.count))) {
        weak[color] = {at:coordStr(r,c,n), count:stones.length, air, exit:liberties.values().next().value};
      }
    }
    const own = weak[game.turn], other = weak[3-game.turn];
    if (own?.air === 1 && other?.air === 1) {
      return '两边都有棋只剩一口气。比较救 ' + own.at + ' 和吃 ' + other.at + '，看有没有一手兼顾的走法。';
    }
    const color = other?.air === 1 ? 3-game.turn : game.turn;
    const chain = weak[color];
    if (chain?.air === 1) {
      const group = (chain.count === 1 ? '这颗' : '这 ' + chain.count + ' 颗') + (color === BLACK ? '黑子' : '白子');
      return chain.at + ' ' + group + '只剩 ' + liberty(chain.exit,n) + ' 一口气。先看这里能不能提子或解围。';
    }
    if (best.eye) return '这里是' + best.eye.name + '。' + side(best.eye.owner) + '能不能把里面的空地隔成两只眼，比抢别处的地更要紧。';
    if (best.snapback) return '两边的气都很紧。先算到对方提子以后，再比较谁能吃回更多。';
    if (best.trapped && best.pv.length >= 5) return '这里有机会连续打吃。沿逃跑方向往前看，留意对方有没有同伴接应。';
    if (best.atari?.length > 1) return '对方有几块棋都只剩两口气。找它们共用的空点，一手威胁两边。';
    if (best.tags?.includes('cut') || best.tags?.includes('connect')) {
      const cutting = best.tags.includes('cut');
      const color = cutting ? 3-game.turn : game.turn;
      const marked = new Set(), groups = [];
      for (const [r,c] of game.neighbors(best.r,best.c)) {
        if (game.board[r][c] !== color || marked.has(r*32+c)) continue;
        const chain = game.getGroup(r,c);
        if (chain.liberties.size === 1) continue;
        for (const [y,x] of chain.stones) marked.add(y*32+x);
        groups.push(coordStr(r,c,n));
      }
      if (groups.length >= 2) return side(color) + '的 ' + groups.join('、') + ' 还没连起来。' +
        (cutting ? '对方想把它们接上，能先占住那个点吗？' : '找一个能把它们连起来的点，别让对方先切断。');
    }
    if (stage === '收官') {
      const {map} = game.estimateTerritory(true);
      let shared = 0;
      for (const row of map) for (const v of row) if (!v) shared++;
      return shared ? '还有 ' + shared + ' 个空点归属未定。沿黑白交界处找缺口，先补容易被冲破的地方。' :
        '盘面上的空地已有边界。检查有没有被围住的死棋，再决定是否停手。';
    }
    if (own?.count > 1 && own.air === 2) return own.at + ' 这块' + side(game.turn) + '有 ' + own.count + ' 子，只有两口气。留意对方能否一路追赶。';
    const offset = n === 9 ? 2 : 3;
    const open = emptyCorners(game);
    if (open.length === 4) return '四个角都空着。借两条边围地，用的棋子比在中间少。';
    if (open.length === 1) return '只剩 ' + coordStr(...open[0],n) + ' 附近的角还空着。抢到这里，下一步就能沿边发展。';
    if (open.length) return '还有 ' + open.length + ' 个空角。比较 ' + open.map(([r,c]) => coordStr(r,c,n)).join('、') + ' 附近的空间。';
    if (other) return other.at + ' 这块' + side(3-game.turn) + '只有两口气。看看它逃跑时能不能接到同伴。';
    // Find the longest gap between two existing stones along a side.
    let gap = 2, advice;
    for (const line of [offset,n-1-offset]) for (const horizontal of [true,false]) {
      let previous;
      for (let i=0; i<n; i++) {
        const [r,c] = horizontal ? [line,i] : [i,line];
        const color = game.board[r][c];
        if (!color) continue;
        if (previous && i-previous.i > gap) {
          gap = i-previous.i;
          const aim = previous.color !== color ? '谁先展开，谁就能限制对方。' :
            color === game.turn ? '看看如何让两边的棋互相照应。' : '留意对方有没有机会把两边连起来。';
          advice = previous.at + ' 到 ' + coordStr(r,c,n) + ' 之间还有 ' + (gap-1) + ' 个空点。' + aim;
        }
        previous = {i,at:coordStr(r,c,n),color};
      }
    }
    return advice || '四个角都有棋了。沿边看一圈，找既能围地又能照应同伴的位置。';
  }

  // The same short explanation is used when replaying an individual ply.
  function idea(m,n,stage) {
    const zone = region(m.r,m.c,n);
    const has = name => m.tags.includes(name);
    if (m.snapback) return ['准备倒扑','先送吃，引对方提子后再吃回 ' + m.snapback.gain + ' 子'];
    if (has('ko')) return ['先提劫','提掉一子，对方不能马上在原处吃回来'];
    if (has('self_atari')) return ['小心只剩一口气','只剩 ' + liberty(m.lastLiberty,n) + ' 一口气，对方下一手就能提子'];
    if (m.capturesCount) {
      const count = m.capturesCount;
      if (m.rescued) return ['提子解围','提掉 ' + count + ' 子，顺便给旁边的 ' + m.rescued + ' 子添气'];
      return ['先提子','堵住最后一口气，吃掉对方 ' + count + ' 子'];
    }
    if (has('save_atari')) return ['先救棋','救出 ' + m.saved + ' 子，整块棋现在有 ' + m.selfLibs + ' 口气'];
    if (m.eye) return has('make_eyes') ? ['先做眼','把空地隔开，给自己的棋留出眼位'] : ['阻止做眼','抢在对方前面，占住能隔开眼位的点'];
    if (has('atari')) {
      if (m.atari.length > 1) return ['一手威胁两处','同时打吃两处，让对方难以兼顾'];
      return ['先打吃','把对方 ' + m.atari[0][1] + ' 子逼到只剩 ' + liberty(m.atari[0][0],n) + ' 一口气'];
    }
    if (has('fill_eye')) return ['小心填眼','填掉自己的眼位，可能让这块棋更难活'];
    if (has('cut')) return ['抢断点','隔开对方的棋，看看哪边更难逃'];
    if (has('connect')) return ['连成一块','接起分开的棋，一起用这 ' + m.selfLibs + ' 口气'];
    if (has('press')) return ['贴住对方','压缩对方的出路，留意自己还剩 ' + m.selfLibs + ' 口气'];
    if (has('invasion')) return ['钻进角里','从角上争地，注意别被封住出口'];
    if (has('corner') || (has('star') && m.corner)) {
      const corner = (m.c < n/2 ? '左' : '右') + (m.r < n/2 ? '上' : '下') + '角';
      const reason = [
        '占住最后一个空角，接下来可以往边上走',
        '在' + corner + '再占一角，看看能否和先前的棋互相照应',
        '从' + corner + '开始围地，给自己留一块发展的空间',
        '在' + corner + '落脚，后面可以沿两边展开'
      ];
      return ['占住' + corner,reason[m.openCorners.length]];
    }
    if (has('first_line') || has('second_line')) return stage === '收官' ?
      ['沿边收尾','沿边争最后的空点，检查旁边有没有缺口'] : ['留意发展空间','贴着边走，向外发展的空间较小'];
    if (has('extend')) return ['接应同伴','沿原来的棋伸出去，连起来有 ' + m.selfLibs + ' 口气'];
    if (has('jump') || has('diagonal')) return ['向外展开','靠着同伴向外走，留意中间的空隙'];
    if (has('approach')) return ['靠近对方','限制对方沿边扩张，给自己找落脚处'];
    if (stage === '收官') return ['封住边界','争取' + zone + '的空点，不给对方轻易穿过的机会'];
    if (m.line <= 4 && zone !== '中间') return ['沿边展开','从' + zone + '向外发展，再看两侧有没有棋可以接应'];
    return ['照应四周','向中间发展，兼顾几处棋，但眼下不容易直接围地'];
  }

  function choose(game,level) {
    const [move] = analyzePosition(game,level,1);
    return (!move || (game.passes && move.score < 0)) ? {pass:true} : move;
  }

  function advance(game,move,played) {
    const color = game.turn;
    if (game.over || (move.color != null && move.color !== color)) {
      throw new RangeError('推演的落子顺序与当前局面不符。');
    }
    if (move.pass) {
      game.pass();
      return {color,pass:true,stage:game.over ? '收官' : phase(game.size,played),
        note:game.over ? '双方连续停手，按盘面数子。' : '把这一手让给对方，留意还有没有值得争的地方。'};
    }
    const {r,c} = move;
    const m = evaluateMoveCandidate(game,r,c,color);
    if (!m) throw new RangeError(game.isLegal(r,c).reason);
    const stage = phase(game.size,played);
    const [,text] = idea(m,game.size,stage);
    game.play(r,c);
    return {r,c,color,stage,note:text + '。'};
  }

  function followUp(moves,n) {
    const [,reply,follow] = moves;
    if (!reply) return '双方都停手了，看看哪几块地的边界已经封住。';
    const first = '如果' + side(reply.color) + (reply.pass ? '停手' : '走 ' + point(reply,n));
    if (!follow) return first + '，双方就连续停手了。';
    if (follow.pass) return first + '，可以考虑停一手。';
    return first + '，' + side(follow.color) + '可考虑 ' + point(follow,n) + '，' + follow.note;
  }

  function plan(game,preferred=null) {
    const n = game.size;
    if (game.over) return {stage:'收官',title:'对局结束',summary:'双方都已停手。',why:'可以在复盘里标记死子。',next:'回看刚才的攻防，试一条别的路线。',moves:[]};
    const board = game.clone();
    let played = stonesPlayed(board);
    const best = choose(board,5);
    const move = preferred && !same(preferred,best) ?
      (preferred.pass ? {pass:true} : {r:preferred.r,c:preferred.c}) : best;
    const stage = best.pass || (move.pass && game.passes) ? '收官' : phase(n,played);
    const summary = overview(board,stage,best);
    const moves = [];
    // If the learner chose a different start, search again on that board.
    // Keep a tactical chase intact instead of replacing the reply mid-line.
    let head = move;
    while (!board.over && moves.length < 6) {
      for (const item of head.pv || [head]) {
        const step = advance(board,item,played);
        moves.push(step);
        if (!step.pass) played++;
        if (board.over || moves.length >= 6) break;
      }
      if (!board.over && moves.length < 6) head = choose(board,5);
    }
    const next = followUp(moves,n);
    if (move.pass) {
      return {stage,title:'考虑停一手',summary,
        why:best.pass ? '暂时没找到明显的好点。停手前再检查自己的棋是否都安全。' :
          '停手就把机会让给对方。也可以比较 ' + point(best,n) + '。',next,moves};
    }
    const m = evaluateMoveCandidate(game,move.r,move.c);
    const [title,text] = idea(m,n,stage);
    let why = '走 ' + point(m,n) + '，' + text + '。';
    if (!same(move,best)) {
      why += best.pass ? '也可以试试停手。' : '也可走 ' + point(best,n) + '，' + idea(best,n,stage)[0] + '。';
    }
    return {stage,title,summary,why,next,moves};
  }

  function key(game) {
    return game.board.map(row => row.join('')).join('') + '/' + game.turn + '/' +
      game.passes + '/' + (game.ko ? game.ko.r*32 + game.ko.c : '-');
  }

  // Reapply (but do not re-emit) the displayed opening line. Each yield
  // contains only new plies. The terminal value holds the result separately.
  function* simulate(game,prefix=[]) {
    const board = game.clone(), limit = 2*board.size*board.size;
    if (prefix.length > limit) throw new RangeError('推演手数超出上限。');
    const seen = new Set([key(board)]);
    let total = 0, played = stonesPlayed(board), cycle = false;
    function push(move) {
      const step = advance(board,move,played);
      total++;
      if (!step.pass) played++;
      const position = key(board);
      cycle = seen.has(position);
      seen.add(position);
      return step;
    }
    for (const step of prefix) push(step);
    while (!board.over && !cycle && total < limit) {
      const moves = [], start = Date.now();
      do {
        moves.push(push(choose(board,2)));
      } while (!board.over && !cycle && total < limit && moves.length < 4 && Date.now()-start < 8);
      yield {moves,total,limit};
    }
    let score = null;
    if (board.over) {
      const {bScore,wScore,diff,komi} = board.estimateTerritory(true);
      score = {bScore,wScore,diff,komi};
    }
    return {total,limit,over:board.over,reason:board.over ? 'passed' : cycle ? 'cycle' : 'limit',score};
  }

  return {plan,simulate};
}

if (typeof module !== 'undefined') module.exports = createGoTutor;
