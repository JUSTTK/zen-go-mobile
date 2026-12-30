// The worker embeds this factory directly, so keep the dependencies explicit.
function createGoTutor(core,review) {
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
      const {map} = game.estimateTerritory(false,false);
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
    if (has('self_atari')) return ['小心只剩一口气','这 ' + m.selfSize + ' 子只剩 ' + liberty(m.lastLiberty,n) + ' 一口气，对方下一手就能提掉'];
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
    if (has('reinforce')) return ['给弱棋补气','让原本只有两口气的 ' + m.reinforced + ' 子接出来，共有 ' + m.selfLibs + ' 口气'];
    if (has('boundary')) return ['沿边收官','挡住对方进入' + zone + '的通道，也给自己的棋留了 ' + m.selfLibs + ' 口气'];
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

  // A local reading score orders candidates. Only the area estimate is in
  // points, and it is always converted to the learner's side before use.
  const margin = (score,player) => player === BLACK ? score.diff : -score.diff;
  function strategy(game,player = game.turn,stage = phase(game.size,stonesPlayed(game))) {
    if (stage === '布局') return {key:'build',label:'建立优势',edge:null,
      tip:'先在角上站稳，再沿边展开。别急着围中间。'};
    const edge = margin(game.estimateTerritory(),player);
    const threshold = game.size / 3;
    if (edge < -threshold) return {key:'fight',label:'寻找反击',edge,
      tip:'先找对方必须应的威胁。争到先手，再抢大处。'};
    if (edge > threshold && (stage === '收官' || edge >= game.size)) {
      return {key:'hold',label:'守住优势',edge,tip:'先补断点、保住大块棋。小利可以让，别拿整块棋冒险。'};
    }
    if (edge > threshold) return {key:'grow',label:'扩大优势',edge,
      tip:'找既能围地又能限制对手的点，让已有的棋互相照应。'};
    return {key:'close',label:'争取领先',edge,tip:stage === '收官' ?
      '先封住双方都想走的缺口，再收小处。' : '双方接近，找能一手兼顾进攻和防守的点。'};
  }

  function priority(m,goal) {
    const attack = m.atari.length * 5 + (m.tags.includes('cut') ? 5 : 0) +
      (m.trapped || m.snapback || m.tags.includes('invasion') ? 7 : 0);
    const safety = (m.saved || m.rescued ? 8 : 0) + (m.friendlyChains > 1 ? 5 : 0) +
      (m.selfLibs > 2 ? 2 : -3);
    if (goal.key === 'fight') return m.net + attack;
    if (goal.key === 'hold') return m.net + safety;
    if (goal.key === 'grow') return m.net + (m.tags.includes('extend') ? 4 : 0) + attack * .4;
    return m.net;
  }

  // When the starting position is symmetric, read equivalent first moves
  // in the same orientation. Otherwise the row-major tie breaker alone can
  // make a reflected opening look like a losing move. Keep this frame fixed
  // even when the continuation breaks the original symmetry.
  function lineReader(start,first) {
    const n = start.size, end = n-1;
    function transform(r,c,kind,undo=false) {
      if (kind&4 && !undo) [r,c] = [c,r];
      if (kind&1) c = end-c;
      if (kind&2) r = end-r;
      if (kind&4 && undo) [r,c] = [c,r];
      return {r,c};
    }
    function preserves(kind) {
      if (start.ko && !same(start.ko,transform(start.ko.r,start.ko.c,kind))) return false;
      for (let r=0;r<n;r++) for (let c=0;c<n;c++) {
        if (!start.board[r][c]) continue;
        const p = transform(r,c,kind);
        if (start.board[p.r][p.c] !== start.board[r][c]) return false;
      }
      return true;
    }
    let kind = 0;
    if (first && !first.pass) {
      let rank = first.r*n + first.c;
      for (let i=1;i<8;i++) {
        const p = transform(first.r,first.c,i);
        if (p.r*n+p.c < rank && preserves(i)) {
          rank = p.r*n+p.c;
          kind = i;
        }
      }
    }
    return (game,level,count=1) => {
      let frame = game;
      if (kind) {
        frame = game.clone();
        for (let r=0;r<n;r++) for (let c=0;c<n;c++) {
          const p = transform(r,c,kind);
          frame.board[p.r][p.c] = game.board[r][c];
        }
        if (game.ko) frame.ko = transform(game.ko.r,game.ko.c,kind);
        const last = frame.lastMove;
        if (last && !last.pass) Object.assign(last,transform(last.r,last.c,kind));
      }
      const choices = analyzePosition(frame,level,count);
      if (!choices.length || (frame.passes && choices[0].score < 0)) {
        return [[{pass:true,color:game.turn}]];
      }
      return choices.map(m => !kind ? m.pv : m.pv.map(p =>
        ({...transform(p.r,p.c,kind,true),color:p.color})));
    };
  }

  function lesson(goal,m,n) {
    if (m.pass) return '停手前，先看自己的大块棋是否安全，边界是否封住。';
    if (m.snapback) return '先算到对方提子之后。这里虽然送吃，却有机会反提更多棋子。';
    if (m.tags.includes('self_atari')) return '下完仍只剩一口气。对方走 ' + liberty(m.lastLiberty,n) +
      ' 就能提走 ' + m.selfSize + ' 子。算不出后续收益时，先考虑别处。';
    if (m.saved || m.rescued) return '这块棋只剩一口气。先把它救出来，才有余力去争别处。';
    if (m.eye) return '先解决这块棋的死活。整块棋的价值通常比边上几目大得多。';
    if (m.atari?.length && goal.key === 'fight') return '打吃让对手忙着救棋。趁它逃跑，看看能不能顺势封住外面。';
    if (m.tags.includes('cut') && goal.key === 'fight') return '把对方分成两块，追赶较弱的一块，借机围住旁边的地。';
    if (m.tags.includes('connect') && goal.key === 'hold') return '先连好自己的棋，让对方找不到可以切断的地方。';
    if (m.reinforced) return '先给这 ' + m.reinforced + ' 子补气。多出一条退路，就不用被对方追着跑。';
    if (m.tags.includes('boundary')) return '沿着双方的交界处看。先占这个点，和让对方先占，哪边围到的地更多？';
    if (m.capturesCount) return '先算提子后自己剩几口气。能安全吃下，再回头看全盘。';
    return goal.tip;
  }

  // Look for a concrete local mistake. An unprotected group, a missed
  // rescue or a cramped opening all make useful examples. Do not invent
  // a bad move in a settled position just to fill a comparison slot.
  function pitfall(game,best,candidates,goal) {
    if (best.pass) return null;
    const n = game.size;
    for (const [r,c] of game.neighbors(best.r,best.c)) {
      const m = evaluateMoveCandidate(game,r,c);
      if (!m || m.capturesCount || m.snapback || !m.tags.includes('self_atari')) continue;
      const after = game.clone();
      after.play(r,c);
      const reply = evaluateMoveCandidate(after,m.lastLiberty >> 5,m.lastLiberty % 32);
      if (reply?.capturesCount >= m.selfSize && !reply.tags.includes('self_atari')) return m;
    }
    if (best.saved || best.rescued || best.capturesCount || best.eye) {
      const slow = candidates.find(m => !m.capturesCount && !m.saved && !m.rescued &&
        !m.eye && !m.atari.length && m.net < best.net - 20);
      if (slow) return {...slow,warning:'这手没有处理眼前的攻防，留意对方会先抢哪里。'};
    }
    if (goal.key === 'build') {
      const y = best.r < n/2 ? 0 : n-1, x = best.c < n/2 ? 0 : n-1;
      for (const [r,c] of [[y,x],[y,best.c],[best.r,x]]) {
        const m = evaluateMoveCandidate(game,r,c);
        if (m?.tags.includes('first_line') && !m.enemyChains && !m.friendlyChains) {
          return {...m,warning:'过早贴边，只有 ' + m.selfLibs + ' 口气，向外展开的空间小。'};
        }
      }
    }
    return null;
  }

  function roots(game,selected,candidates,best,goal,stage) {
    const result = [];
    function add(m,role) {
      if (!m || result.some(row=>same(row.move,m))) return;
      const move = m.pass ? {pass:true} : {r:m.r,c:m.c};
      const note = m.pass ? '让对方先走，检查还有没有值得争的地方。' :
        m.warning || (role === 'risk' ? idea(m,game.size,stage)[1] + '。' :
          stage === '布局' && m.corner && (m.tags.includes('star') || m.tags.includes('corner')) ?
            (m.line === 3 ? '从边上数第三路，围角容易，向中间发展的空间稍小。' :
              '从边上数第四路，向中间发展更快，也要留意角上的空隙。') : lesson(goal,m,game.size));
      result.push({move,role,note});
    }
    add(selected,same(selected,best) ? 'main' : 'custom');
    if (result[0].role === 'custom') {
      result[0].competitive = candidates.includes(selected) && !selected.danger &&
        !selected.tags.includes('self_atari') && selected.net >= best.net-28;
    }
    add(best,'main');
    if (best.pass) return {options:result,reserve:[]};
    // When behind, include a forcing counterattack even if a quieter move
    // scored higher. Never trade a clear tactical win for a speculative line.
    const alternatives = candidates.filter(m => !same(m,best) && !same(m,selected) &&
      !m.danger && !m.tags.includes('self_atari') && m.net >= best.net - 28);
    const attack = alternatives.find(m => m.atari.length || m.tags.includes('cut') ||
      m.snapback || m.capturesCount || m.tags.includes('invasion'));
    // In an empty corner compare different distances from the edge, not
    // two rotations of the same star point.
    const other = (goal.key === 'fight' && attack) || (goal.key === 'build' && best.tags.includes('star') &&
      alternatives.find(m=>m.tags.includes('corner') && m.line !== best.line)) || alternatives[0];
    add(other,'other');
    if (result.length < 3) add(pitfall(game,best,candidates,goal),'risk');
    if (result.length < 3) add(alternatives.find(m => m !== other),'other');
    if (result.length === 1) {
      const slow = candidates.find(m=>!same(m,best));
      if (slow) add({...slow,warning:'先走这里就让出了 ' + point(best,game.size) + '，看看对方能否抓住机会。'},'risk');
    }
    // Reserve two credible moves for difficult positions. Keep the best
    // remaining local candidate and one that changes the direction of play.
    const left = alternatives.filter(m=>!result.some(row=>same(row.move,m)));
    const distance = m => Math.abs(m.r-best.r) + Math.abs(m.c-best.c);
    const far = left.slice().sort((a,b)=>distance(b)-distance(a))[0];
    const options = result.slice();
    add(left[0],'other');
    add(far,'other');
    return {options,reserve:result.slice(options.length)};
  }

  function advance(game,move,played) {
    const color = game.turn;
    if (game.over || (move.color != null && move.color !== color)) {
      throw new RangeError('推演的落子顺序与当前局面不符。');
    }
    if (move.pass) {
      game.pass();
      return {color,pass:true,stage:'收官',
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

  // Compare the opponent's strong replies after the SAME first move. The
  // short positions are evaluated separately from the single long rollout.
  // Only the first branch supplies the principal line in the six-step lesson.
  function readReplies(game,option,played,stage) {
    const after = game.clone(), player = after.turn, n = game.size;
    const first = advance(after,option.move,played);
    const read = lineReader(game,first);
    const replies = [];
    const lines = after.over ? [] : read(after,5,3);
    let risk = 0;
    const edges = [];
    for (const line of lines) {
      const copy = after.clone();
      const move = advance(copy,line[0],played + (first.pass ? 0 : 1));
      let next = null;
      if (!copy.over) {
        const response = line[1] || read(copy,5)[0][0];
        next = advance(copy,response,played + (first.pass ? 0 : 1) + (move.pass ? 0 : 1));
      }
      const lost = copy.captures[3-player] - game.captures[3-player];
      const gained = copy.captures[player] - game.captures[player];
      if (lost > gained) risk = Math.max(risk,lost-gained >= 2 ? 2 : 1);
      if (!first.pass && copy.board[first.r][first.c] === player &&
          copy.getGroup(first.r,first.c).liberties.size === 1 && !copy.ko && gained <= lost) risk = Math.max(1,risk);
      const edge = stage === '布局' || copy.over ? null : margin(copy.estimateTerritory(false),player);
      if (edge !== null) edges.push(edge);
      const note = !next ? '双方停手，按盘面数子。' : next.pass ? '可以考虑停一手，先看边界是否封住。' :
        '你可走 ' + point(next,n) + '，' + next.note;
      replies.push({move,next,note,edge});
    }
    const spread = edges.length > 1 ? +(Math.max(...edges)-Math.min(...edges)).toFixed(1) : 0;
    if (spread > n*.6) risk = Math.max(risk,1);
    const assessment = risk === 2 ? {label:'有丢子风险',detail:'有应法会让你在这几手中净损两子以上，先看能不能救回。'} :
      risk ? {label:'留意反击',detail:spread > n*.6 ? '对方应法不同，短线估分相差约 ' + spread + ' 目。' :
        '有应法会让你丢子或只剩一口气，注意接应。'} :
      replies.length < 2 ? {label:'应法有限',detail:'暂时没有找到第二种合适的应法。'} :
        {label:'短线较稳',detail:'试算了 ' + replies.length + ' 种应法，暂未发现明显的丢子风险。'};
    option.replies = replies;
    option.assessment = {...assessment,risk};
    return {read,continuation:lines[0] || []};
  }

  function plan(game,preferred=null,allOptions=true) {
    const n = game.size;
    if (game.over) return {stage:'收官',title:'对局结束',summary:'双方都已停手。',why:'可以在复盘里标记死子。',next:'回看刚才的攻防，试一条别的路线。',moves:[],options:[]};
    const board = game.clone();
    let played = stonesPlayed(board);
    let goal = strategy(game);
    const candidates = analyzePosition(board,5,8).sort((a,b)=>priority(b,goal)-priority(a,goal));
    const best = !candidates.length || (game.passes && candidates[0].score < 0) ? {pass:true} : candidates[0];
    let move = best;
    if (preferred && !same(preferred,best)) {
      move = preferred.pass ? {pass:true} : candidates.find(m=>same(m,preferred)) ||
        evaluateMoveCandidate(board,preferred.r,preferred.c);
      if (!move) throw new RangeError(board.isLegal(preferred.r,preferred.c).reason);
    }
    const stage = best.pass || (move.pass && game.passes) ? '收官' : phase(n,played);
    if (stage === '收官' && phase(n,played)!==stage) goal = strategy(game,game.turn,stage);
    const summary = overview(board,stage,best);
    const {options,reserve} = roots(game,move,candidates,best,goal,stage);
    const {read,continuation} = readReplies(game,options[0],played,stage);
    if (allOptions) {
      for (const row of options.slice(1)) readReplies(game,row,played,stage);
    }
    const moves = [];
    let head = [move,...continuation];
    while (!board.over && moves.length < 6) {
      for (const item of head) {
        const step = advance(board,item,played);
        moves.push(step);
        if (!step.pass) played++;
        if (board.over || moves.length >= 6) break;
      }
      if (!board.over && moves.length < 6) head = read(board,5)[0];
    }
    const next = followUp(moves,n);
    const advice = {...goal,tip:options[0].note};
    if (move.pass) {
      return {stage,title:'考虑停一手',summary,options,reserve,advice,
        why:best.pass ? '暂时没找到明显的好点。停手前再检查自己的棋是否都安全。' :
          '停手就把机会让给对方。也可以比较 ' + point(best,n) + '。',next,moves};
    }
    const m = evaluateMoveCandidate(game,move.r,move.c);
    const [title,text] = idea(m,n,stage);
    let why = '走 ' + point(m,n) + '，' + text + '。';
    if (!same(move,best)) {
      why += best.pass ? '也可以试试停手。' : '也可走 ' + point(best,n) + '，' + idea(best,n,stage)[0] + '。';
    }
    return {stage,title,summary,why,next,moves,advice,options,reserve};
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
    const read = lineReader(game,prefix[0]);
    const pending = [];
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
        // Re-read for both sides after at most three plies. Keep the queue
        // across yields, so timing and device speed cannot change the line.
        if (!pending.length) {
          pending.push(...read(board,4)[0].slice(0,3));
        }
        moves.push(push(pending.shift()));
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

  // Compare like for like. Every candidate receives the same reply search,
  // including an intentionally risky example. A learner's arbitrary choice
  // can be tested without displacing the recommended moves.
  function* compare(game,initial) {
    const rows = initial.options.slice();
    const results = [];
    for (let index=0; index<rows.length; index++) {
      const row = rows[index];
      const reading = index ? plan(game,row.move,false) : initial;
      const prefix = reading.moves;
      const line = prefix.slice();
      yield {index,moves:prefix,total:prefix.length};
      const run = simulate(game,prefix);
      let next;
      while (!(next=run.next()).done) {
        line.push(...next.value.moves);
        yield {index,...next.value};
      }
      const summary = next.value;
      if (review) summary.turning = review.review(game,line,game.turn);
      const edge = summary.over ? margin(summary.score,game.turn) : null;
      results.push({index,edge,reading});
      yield {index,total:summary.total,moves:[],summary,edge};
    }
    const main = rows.findIndex(row=>row.role==='main');
    const viable = results.filter(({index,edge}) => edge !== null &&
      (rows[index].role === 'main' || rows[index].role === 'other' || rows[index].competitive));
    // Preserve a sound local recommendation when it also wins. A single
    // optimistic finish isn't enough to justify chasing a larger margin.
    const risk = row => rows[row.index].assessment?.risk || 0;
    const primary = results[main];
    const winners = viable.filter(row=>row.edge>0).sort((a,b)=>risk(a)-risk(b));
    let chosen = primary?.edge > 0 && risk(primary) <= risk(winners[0]) ? primary :
      winners[0] || viable.sort((a,b)=>b.edge-a.edge)[0];
    let extra;
    // Only widen a losing search. Accumulate the probe privately so it
    // cannot overwrite a line being read, scrubbed or played by the user.
    if (chosen && chosen.edge < 0) {
      for (const option of initial.reserve || []) {
        if (rows.some(row=>same(row.move,option.move))) continue;
        const reading = plan(game,option.move,false);
        const moves = reading.moves.slice();
        const run = simulate(game,reading.moves);
        let next;
        while (!(next=run.next()).done) {
          moves.push(...next.value.moves);
          yield {probe:option.move,total:moves.length};
        }
        const summary = next.value;
        if (!summary.over) continue;
        const edge = margin(summary.score,game.turn);
        if (edge <= chosen.edge) continue;
        chosen = {index:rows.length,edge,reading};
        const {replies,assessment} = reading.options[0];
        extra = {...option,replies,assessment,moves,summary,edge};
        if (edge > 0) break;
      }
    }
    if (extra) {
      if (review) extra.summary.turning = review.review(game,extra.moves,game.turn);
      rows.push({move:extra.move,role:extra.role,note:extra.note,replies:extra.replies,assessment:extra.assessment});
    }
    const recommended = chosen?.index ?? main;
    const result = {recommended,winning:!!chosen && chosen.edge>0,extra};
    if (recommended !== main && result.winning && main === 0) {
      // Feed a better first move back to the live lesson without replacing
      // a point explicitly selected by the player.
      const reading = chosen.reading;
      const options = rows.map(row=>({...row}));
      options[main].role = 'other';
      options[recommended].role = 'main';
      options.unshift(...options.splice(recommended,1));
      result.update = {...reading,options,reserve:[],summary:overview(game,reading.stage,
        evaluateMoveCandidate(game,options[0].move.r,options[0].move.c)),
        why:'比较后建议走 ' + point(options[0].move,game.size) + '，' + reading.moves[0].note};
    }
    return result;
  }

  return {plan,simulate,compare,strategy};
}

if (typeof module !== 'undefined') module.exports = createGoTutor;
