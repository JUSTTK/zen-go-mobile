// Rules, local analysis and coaching are shared by the UI, worker and tests.
function createGoCore() {
  'use strict';
  const EMPTY = 0, BLACK = 1, WHITE = 2;
  const COLS = 'ABCDEFGHJKLMNOPQRST'; // Standard Go omits I

  class GoEngine {
    constructor(size = 9) {
      this.size = size;
      this.reset(size);
    }
    reset(size = this.size) {
      this.size = size;
      this.board = Array.from({ length: size }, () => new Uint8Array(size));
      this.turn = BLACK;
      this.captures = { [BLACK]: 0, [WHITE]: 0 };
      this.ko = null; // {r, c} forbidden immediate recapture
      this.lastMove = null;
      this.passes = 0;
      this.over = false;
    }
    clone() {
      // Search makes many short-lived positions. Don't allocate a blank
      // board only to throw it away when copying the rows.
      const g = Object.create(GoEngine.prototype);
      g.size = this.size;
      g.board = this.board.map(row => row.slice());
      g.turn = this.turn;
      g.captures = { [BLACK]: this.captures[BLACK], [WHITE]: this.captures[WHITE] };
      g.ko = this.ko ? { ...this.ko } : null;
      g.lastMove = this.lastMove ? { ...this.lastMove } : null;
      g.passes = this.passes;
      g.over = this.over;
      return g;
    }
    inBounds(r, c) {
      return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < this.size && c >= 0 && c < this.size;
    }
    neighbors(r, c) {
      const res = [];
      if (r > 0) res.push([r - 1, c]);
      if (r < this.size - 1) res.push([r + 1, c]);
      if (c > 0) res.push([r, c - 1]);
      if (c < this.size - 1) res.push([r, c + 1]);
      return res;
    }
    getGroup(r, c, board = this.board) {
      const color = board[r][c];
      if (color === EMPTY) return { stones: [], liberties: new Set() };
      const visited = new Set();
      const stones = [];
      const liberties = new Set();
      const stack = [[r, c]];
      visited.add(r * 32 + c);
      while (stack.length) {
        const [cr, cc] = stack.pop();
        stones.push([cr, cc]);
        for (const [nr, nc] of this.neighbors(cr, cc)) {
          const v = board[nr][nc];
          const key = nr * 32 + nc;
          if (v === EMPTY) liberties.add(key);
          else if (v === color && !visited.has(key)) {
            visited.add(key);
            stack.push([nr, nc]);
          }
        }
      }
      return { stones, liberties };
    }
    // A cache is shared only while ranking moves on the same unchanged board.
    // The same chain can touch a point from several sides. Count it just once.
    analyzeMove(r, c, color = this.turn, groups = new Map()) {
      if (this.over) return { ok: false, reason: '对局已结束。可以悔棋或开始新局。' };
      if (!this.inBounds(r, c)) return { ok: false, reason: '请点棋盘内的交叉点。' };
      if (this.board[r][c] !== EMPTY) return { ok: false, reason: '这里已有棋子，请点空的交叉点。' };
      if (this.ko && color === this.turn && this.ko.r === r && this.ko.c === c) {
        return { ok: false, reason: '这里是劫。刚被吃掉的子不能马上吃回来，请先下在别处。' };
      }
      const friendly = new Set(), enemy = new Set(), liberties = new Set();
      for (const [nr, nc] of this.neighbors(r, c)) {
        const key = nr * 32 + nc;
        const stone = this.board[nr][nc];
        if (stone === EMPTY) { liberties.add(key); continue; }
        let group = groups.get(key);
        if (!group) {
          group = this.getGroup(nr, nc);
          for (const [sr, sc] of group.stones) groups.set(sr * 32 + sc, group);
        }
        (stone === color ? friendly : enemy).add(group);
      }
      let selfSize = 1;
      for (const group of friendly) {
        selfSize += group.stones.length;
        for (const key of group.liberties) liberties.add(key);
      }
      const point = r * 32 + c;
      liberties.delete(point);

      // Captured stones become liberties only where they touch the joined chain.
      const captured = [];
      for (const group of enemy) {
        if (group.liberties.size !== 1) continue;
        for (const [sr, sc] of group.stones) {
          captured.push([sr, sc]);
          for (const [nr, nc] of this.neighbors(sr, sc)) {
            const key = nr * 32 + nc;
            if (key === point || friendly.has(groups.get(key))) {
              liberties.add(sr * 32 + sc);
              break;
            }
          }
        }
      }
      if (!liberties.size) return { ok: false, reason: '下在这里，自己没气，也吃不到对方的子。换个点试试。' };
      const ko = captured.length === 1 && selfSize === 1 && liberties.size === 1
        ? { r: captured[0][0], c: captured[0][1] } : null;
      return { ok: true, friendly, enemy, captured, liberties, selfSize, ko };
    }
    isLegal(r, c, color = this.turn) {
      const move = this.analyzeMove(r, c, color);
      if (!move.ok) return move;
      return { ok: true, captured: move.captured.length, selfLiberties: move.liberties.size };
    }
    play(r, c, color = this.turn) {
      const move = this.analyzeMove(r, c, color);
      if (!move.ok) return move;
      this.board[r][c] = color;
      for (const [sr, sc] of move.captured) this.board[sr][sc] = EMPTY;
      this.captures[color] += move.captured.length;
      this.ko = move.ko;
      this.lastMove = { r, c, color };
      this.turn = color === BLACK ? WHITE : BLACK;
      this.passes = 0;
      return { ok: true, captured: move.captured };
    }
    pass() {
      if (this.over) return { ok: false, over: true, reason: '双方都已停一手，对局结束。' };
      const color = this.turn;
      this.ko = null;
      this.lastMove = { pass: true, color };
      this.turn = color === BLACK ? WHITE : BLACK;
      this.passes++;
      if (this.passes >= 2) this.over = true;
      return { ok: true, over: this.over };
    }
    estimateTerritory(final = this.over, influence = !final) {
      // Count stones and surrounded points. While playing, shade nearby open
      // points by influence; after two passes, shared space is neutral.
      const n = this.size;
      const map = Array.from({ length: n }, () => new Int8Array(n)); // 1=B, -1=W, 0=neutral
      const visited = Array.from({ length: n }, () => new Uint8Array(n));
      let bArea = 0, wArea = 0;

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (this.board[r][c] === BLACK) { bArea++; map[r][c] = 1; }
          else if (this.board[r][c] === WHITE) { wArea++; map[r][c] = -1; }
        }
      }
      const stoneCount = bArea + wArea;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (this.board[r][c] === EMPTY && !visited[r][c]) {
            const region = [];
            let touchB = false, touchW = false, sides = 0;
            const q = [[r, c]];
            visited[r][c] = 1;
            while (q.length) {
              const [cr, cc] = q.pop();
              region.push([cr, cc]);
              if (cr === 0) sides |= 1;
              if (cr === n-1) sides |= 2;
              if (cc === 0) sides |= 4;
              if (cc === n-1) sides |= 8;
              for (const [nr, nc] of this.neighbors(cr, cc)) {
                const v = this.board[nr][nc];
                if (v === BLACK) touchB = true;
                else if (v === WHITE) touchW = true;
                else if (!visited[nr][nc]) { visited[nr][nc] = 1; q.push([nr, nc]); }
              }
            }
            // After a corner fight only the outside player's stones may
            // touch the rest of the board. That does not settle the outside.
            // Final area scoring after both players pass is unchanged.
            const enclosed = final || (sides !== 15 && region.length < n*n/2);
            if (enclosed && touchB && !touchW) {
              bArea += region.length;
              for (const [rr, cc] of region) map[rr][cc] = 1;
            } else if (enclosed && touchW && !touchB) {
              wArea += region.length;
              for (const [rr, cc] of region) map[rr][cc] = -1;
            } else if (!final && influence && stoneCount) {
              for (const [rr, cc] of region) {
                let inf = 0;
                for (let sr = Math.max(0, rr - 4); sr <= Math.min(n - 1, rr + 4); sr++) {
                  const radius = 4 - Math.abs(sr - rr);
                  for (let sc = Math.max(0, cc - radius); sc <= Math.min(n - 1, cc + radius); sc++) {
                    const sv = this.board[sr][sc];
                    if (sv === EMPTY) continue;
                    const d = Math.abs(sr - rr) + Math.abs(sc - cc);
                    inf += (sv === BLACK ? 1 : -1) / (d * d + 0.5);
                  }
                }
                if (inf > 0.35) { map[rr][cc] = 1; bArea += 0.65; }
                else if (inf < -0.35) { map[rr][cc] = -1; wArea += 0.65; }
              }
            }
          }
        }
      }
      const komi = n === 9 ? 5.5 : 7.5;
      const diff = bArea - (wArea + komi);
      // This meter is a rough visual aid. Keep early fluctuations small.
      const confidence = final ? 1 : Math.min(1, stoneCount / (n * 2));
      const winRateB = Math.round(50 + Math.tanh(diff / (n === 9 ? 10 : 18)) * 47 * confidence);
      return { map, bScore: +(bArea.toFixed(1)), wScore: +((wArea + komi).toFixed(1)), diff: +(diff.toFixed(1)), winRateB, komi };
    }
  }

  function coordStr(r, c, size) {
    return COLS[c] + (size - r);
  }

  function getStarPoints(size) {
    if (size === 9) return [[2,2],[2,6],[4,4],[6,2],[6,6]];
    if (size === 13) return [[3,3],[3,9],[6,6],[9,3],[9,9]];
    return [[3,3],[3,9],[3,15],[9,3],[9,9],[9,15],[15,3],[15,9],[15,15]];
  }

  /* ==================== AI ENGINE & TACTICAL TEACHING CLASSIFIER ==================== */
  function isTrueEye(engine, r, c, color) {
    for (const [nr, nc] of engine.neighbors(r, c)) {
      if (engine.board[nr][nc] !== color) return false;
    }
    const diags = [[r-1,c-1],[r-1,c+1],[r+1,c-1],[r+1,c+1]].filter(([dr,dc]) => engine.inBounds(dr,dc));
    const opp = color === BLACK ? WHITE : BLACK;
    let oppDiag = 0;
    for (const [dr, dc] of diags) {
      if (engine.board[dr][dc] === opp) oppDiag++;
    }
    return diags.length < 4 ? oppDiag === 0 : oppDiag <= 1;
  }

  // Compare the still-open corners without treating a center or side star
  // as a corner. Also used to vary the opening lesson as play develops.
  function emptyCorners(engine) {
    const n = engine.size;
    const offset = n === 9 ? 2 : 3;
    return getStarPoints(n).filter(([r, c]) => {
      if (r === (n - 1) / 2 || c === (n - 1) / 2) return false;
      for (let i = 0; i <= offset; i++) {
        for (let j = 0; j <= offset; j++) {
          if (engine.board[r === offset ? i : n - 1 - i][c === offset ? j : n - 1 - j]) return false;
        }
      }
      return true;
    });
  }

  // Recognize the vital point of a straight/bent three only when one
  // connected chain surrounds the entire shape and has no outside liberties.
  function threePointEye(engine, r, c) {
    const ends = [], walls = [];
    for (const [i, j] of engine.neighbors(r, c)) {
      if (engine.board[i][j]) walls.push([i,j]);
      else ends.push([i,j]);
    }
    if (ends.length !== 2) return null;
    const expectedLiberties = walls.length ? 3 : 2;
    for (const [a,b] of ends) {
      for (const [i,j] of engine.neighbors(a,b)) {
        if (i === r && j === c) continue;
        if (!engine.board[i][j]) return null;
        walls.push([i,j]);
      }
    }
    const [i,j] = walls[0];
    const owner = engine.board[i][j];
    if (walls.some(([a,b]) => engine.board[a][b] !== owner)) return null;
    const chain = engine.getGroup(i,j);
    if (chain.liberties.size !== expectedLiberties) return null;
    const connected = new Set(chain.stones.map(([a,b]) => a * 32 + b));
    if (walls.some(([a,b]) => !connected.has(a * 32 + b))) return null;
    const straight = ends[0][0] === ends[1][0] || ends[0][1] === ends[1][1];
    return { owner, ends, name: straight ? '直三' : '曲三' };
  }

  // The unique junction in these small nakade shapes is vital for both
  // sides. Count empty neighbors, not the direction the shape happens to
  // face. Only accept a single surrounding chain with no outside liberties.
  function eyeJunction(game, r, c) {
    const queue = [[r,c]], space = new Set([r * 32 + c]);
    const wall = new Set(), degrees = [];
    let owner = EMPTY, anchor;
    for (const [i,j] of queue) {
      let degree = 0;
      for (const [a,b] of game.neighbors(i,j)) {
        const v = game.board[a][b], key = a * 32 + b;
        if (v) {
          if (owner && v !== owner) return null;
          owner = v;
          anchor = [a,b];
          wall.add(key);
        } else {
          degree++;
          if (space.has(key)) continue;
          if (space.size >= 6) return null;
          space.add(key);
          queue.push([a,b]);
        }
      }
      if (!degrees.length && degree < 3) return null;
      if (degrees.length && degree >= degrees[0]) return null;
      degrees.push(degree);
    }
    if (!anchor) return null;
    const name = {1113:'丁四',12223:'刀把五',11114:'十字五',112224:'花六'}[degrees.sort().join('')];
    if (!name) return null;
    const chain = game.getGroup(...anchor);
    if (chain.liberties.size > space.size) return null;
    for (const point of chain.liberties) if (!space.has(point)) return null;
    for (const [a,b] of chain.stones) wall.delete(a * 32 + b);
    if (wall.size) return null;
    const ends = queue.slice(1).filter(([a,b]) =>
      game.neighbors(a,b).filter(([x,y]) => !game.board[x][y]).length === 1);
    return {owner, ends, name, junction:true};
  }

  // Check the actual sequence before accepting a throw-in. A gain is only
  // real if recapture is legal, profitable and the new chain survives.
  function readSnapback(game, r, c, color, maxThrows = 2) {
    const trial = game.clone(), pv = [];
    let cost = 0;
    for (let i = 0; i <= maxThrows; i++) {
      const attack = trial.play(r,c,color);
      if (!attack.ok) return null;
      pv.push({r,c,color});
      const libs = trial.getGroup(r,c).liberties;
      if (attack.captured.length > cost && cost && libs.size > 1) {
        return {cost, gain:attack.captured.length, pv};
      }
      if (libs.size !== 1 || trial.ko || attack.captured.length) return null;
      const point = libs.values().next().value;
      const y = point >> 5, x = point % 32;
      const reply = trial.play(y,x);
      if (!reply.ok || !reply.captured.length || trial.ko) return null;
      cost += reply.captured.length;
      pv.push({r:y,c:x,color:3-color});
    }
    return null;
  }

  function evaluateMoveCandidate(engine, r, c, color = engine.turn, groups = new Map()) {
    const move = engine.analyzeMove(r, c, color, groups);
    if (!move.ok) return null;
    const n = engine.size;
    const opp = color === BLACK ? WHITE : BLACK;
    const { friendly, enemy, captured, liberties, selfSize, ko } = move;
    const selfLibs = liberties.size;
    const capturesCount = captured.length;
    const tags = [];
    let score = 0;

    // Adjacent chains can share their last liberty. A double atari requires
    // two different exits; removing a chain is not a cut.
    let saved = 0, previousLibs = 0, enemyLibs = Infinity, enemyChains = 0;
    let reinforced = 0, pressed = 0;
    const threats = new Map();
    let weakGroup, weakNeighbor;
    for (const group of friendly) {
      // Merely filling the last liberty does not count as a rescue.
      if (group.liberties.size === 1 && selfLibs >= 2) saved += group.stones.length;
      if (group.liberties.size === 2 && selfLibs >= 3) reinforced += group.stones.length;
      previousLibs = group.liberties.size;
    }
    for (const group of enemy) {
      if (group.liberties.size === 1) continue;
      enemyChains++;
      if (group.liberties.size === 3) pressed += group.stones.length;
      if (group.liberties.size - 1 < enemyLibs) {
        enemyLibs = group.liberties.size - 1;
        weakGroup = group;
      }
      if (group.liberties.size === 2) {
        for (const liberty of group.liberties) {
          if (liberty !== r * 32 + c) threats.set(liberty, (threats.get(liberty) || 0) + group.stones.length);
        }
      }
    }
    const atari = [...threats].sort((a, b) => b[1] - a[1]);
    // Capturing a neighboring chain can rescue a block without playing
    // directly on its last liberty. Don't count the same block twice.
    let rescued = 0;
    if (capturesCount) {
      const seen = new Set(friendly);
      for (const [i,j] of captured) {
        for (const [y,x] of engine.neighbors(i,j)) {
          if (engine.board[y][x] !== color) continue;
          const chain = groups.get(y * 32 + x) || engine.getGroup(y,x);
          if (seen.has(chain)) continue;
          for (const [a,b] of chain.stones) groups.set(a*32+b,chain);
          seen.add(chain);
          if (chain.liberties.size === 1) rescued += chain.stones.length;
        }
      }
      score += 48 + capturesCount * 29 + rescued * 22;
      tags.push('capture');
      if (ko) tags.push('ko');
    }
    if (saved && selfLibs >= 2) {
      score += 47 + saved * 25;
      tags.push('save_atari');
    }
    const lastLiberty = selfLibs === 1 ? liberties.values().next().value : null;
    let snapback = null;
    if (selfLibs === 1 && !ko) {
      if (!capturesCount && threats.has(lastLiberty) && selfSize <= 3) {
        snapback = readSnapback(engine,r,c,color);
      }
      if (snapback) {
        score += 70 + 18 * (snapback.gain - snapback.cost);
        tags.push('snapback');
      } else {
        score -= 55 + selfSize * 26;
        tags.push('self_atari');
      }
    }
    if (atari.length && selfLibs >= 2) {
      score += 31 + 10 * Math.min(6, atari[0][1]);
      if (atari.length > 1) score += 26;
      tags.push('atari');
    }
    if (friendly.size >= 2) {
      score += enemyChains ? 20 : 9;
      tags.push('connect');
    }
    if (enemyChains >= 2 && selfLibs >= 2) {
      // A cached chain can be traversed from a different end. Use the same
      // contact point for the preview and the explanation after playing.
      weakNeighbor = weakGroup.stones.reduce((key,[i,j]) =>
        Math.abs(i-r) + Math.abs(j-c) === 1 ? Math.min(key,i*32+j) : key, Infinity);
      score += 18;
      tags.push('cut');
    }
    if (friendly.size === 1 && isTrueEye(engine, r, c, color)) {
      score -= 120;
      tags.push('fill_eye');
    }
    const eye = capturesCount || selfLibs < 2 ? null :
      selfLibs === 2 ? threePointEye(engine,r,c) : eyeJunction(engine,r,c);
    if (eye) {
      tags.push(eye.owner === color ? 'make_eyes' : 'break_eyes');
      score += 145;
    }

    const board = engine.board;
    const edgeR = Math.min(r, n - 1 - r);
    const edgeC = Math.min(c, n - 1 - c);
    const line = Math.min(edgeR, edgeC) + 1;
    const star = getStarPoints(n).some(([sr, sc]) => sr === r && sc === c);
    const corner = edgeR <= 3 && edgeC <= 3;
    let local = 0, diagonalFriend = false, diagonalEnemy = false;
    let triangle = false, jump = false, tigerPoint = null;
    for (let i = Math.max(0, r - 2); i <= Math.min(n - 1, r + 2); i++) {
      for (let j = Math.max(0, c - 2); j <= Math.min(n - 1, c + 2); j++) {
        if (board[i][j] !== EMPTY) local++;
        if (Math.abs(i - r) !== 1 || Math.abs(j - c) !== 1) continue;
        if (board[i][j] === color) diagonalFriend = true;
        if (board[i][j] === opp) diagonalEnemy = true;
        // A 2x2 square containing three friendly stones and one empty point.
        const square = [board[i][j], board[i][c], board[r][j]];
        if (square.includes(EMPTY) && square.filter(v => v === color).length === 2) triangle = true;
      }
    }
    for (const [i, j] of engine.neighbors(r, c)) {
      if (board[i][j] !== EMPTY) continue;
      const farR = i * 2 - r, farC = j * 2 - c;
      if (engine.inBounds(farR, farC) && board[farR][farC] === color) jump = true;
      if (!diagonalFriend && !jump) continue;
      const around = engine.neighbors(i, j);
      if (around.length === 4 && around.filter(([a,b]) => board[a][b] === color).length === 2 &&
          !around.some(([a,b]) => board[a][b] === opp)) {
        tigerPoint = i * 32 + j;
      }
    }

    if (enemyChains && selfLibs >= 2) {
      score += enemyLibs === 2 ? 14 : 6;
      if (selfLibs === 2 && !saved && !capturesCount) score -= 10;
      tags.push('press');
    } else if (friendly.size === 1 && !capturesCount) {
      score += Math.min(6, (selfLibs - previousLibs) * 3);
      tags.push('extend');
    }
    if (reinforced && !saved && !capturesCount && !eye) {
      // A long string on two liberties is more urgent than a loose stone.
      score += Math.min(14,2 + reinforced*2);
      tags.push('reinforce');
    }
    if (pressed > 1 && selfLibs >= 3) score += Math.min(8,pressed);
    if (line <= 2 && local >= 7 && friendly.size && enemyChains &&
        selfLibs >= 3 && !capturesCount && !atari.length && !eye) {
      // Safe moves along a crowded boundary are worth more than filling
      // an isolated point. Captures and forced replies already rank higher.
      score += 6;
      tags.push('boundary');
    }
    if (triangle && friendly.size === 1 && !enemy.size && !saved) {
      score -= 9;
      tags.push('empty_tri');
    }
    if (tigerPoint !== null && selfLibs >= 3 && !enemy.size) {
      score += 9;
      tags.push('tiger');
    }
    let openCorners = [], freshCorner = false;
    if (!friendly.size && !enemy.size) {
      // An untouched corner is worth more than the center star in the opening.
      if (corner && line >= 3 && !local) {
        for (const [i, j] of emptyCorners(engine)) {
          if ((i < n / 2) === (r < n / 2) && (j < n / 2) === (c < n / 2)) freshCorner = true;
          else openCorners.push([i, j]);
        }
      }
      if (!local && star && (!corner || freshCorner)) {
        score += corner ? 28 : line === 4 ? 17 : 10;
        tags.push('star');
      } else if (freshCorner) {
        score += 21;
        tags.push('corner');
      } else if (n >= 13 && edgeR === 2 && edgeC === 2 &&
                 board[r < n / 2 ? 3 : n - 4][c < n / 2 ? 3 : n - 4] === opp) {
        score += 17;
        tags.push('invasion');
      } else if (diagonalEnemy) {
        score += 8;
        tags.push('approach');
      } else if (diagonalFriend) {
        score += 7;
        tags.push('diagonal');
      } else if (jump) {
        score += 10;
        tags.push('jump');
      } else if (line === 1) {
        tags.push('first_line');
      } else if (line === 2) {
        tags.push('second_line');
      } else if (line <= 4) {
        score += 12 - Math.min(8, local * 2);
        tags.push('side');
      } else {
        score += local ? 6 : 3;
        tags.push('center');
      }
      // In open space, avoid early jumps onto the very edge of the board.
      if (line === 1) score -= local > 2 ? 4 : 15;
      if (line === 2 && local <= 1) score -= 4;
      // Develop on a roomy third or fourth line before closing gaps
      // between already secure stones. Prefer an extension with support.
      if ((line === 3 || line === 4) && !freshCorner && !diagonalEnemy && !diagonalFriend) {
        let support = false;
        for (const [dy,dx] of [[0,1],[1,0],[0,-1],[-1,0]]) {
          for (let dist = 2; dist <= 4; dist++) {
            const i = r + dy*dist, j = c + dx*dist;
            if (!engine.inBounds(i,j)) break;
            if (board[i][j] === EMPTY) continue;
            if (board[i][j] === color && dist >= 3) support = true;
            break;
          }
        }
        score += support ? 8 : 3;
      }
    }
    return {
      r, c, score, tags, selfLibs, selfSize, capturesCount, saved, atari, enemyLibs, openCorners, eye,
      friendlyChains: friendly.size, previousLibs, line, corner, tigerPoint, weakNeighbor, enemyChains,
      lastLiberty, snapback, rescued, reinforced, pressed
    };
  }

  // Score each legal point once per position. Keep the quick hints cheap
  // enough for the UI, sharing group data even when a stone borders many gaps.
  function getTopRecommendations(engine, color, count = 3) {
    if (engine.over || count < 1) return [];
    const candidates = [], groups = new Map();
    const {map} = engine.estimateTerritory(false,false);
    for (let r = 0; r < engine.size; r++) {
      for (let c = 0; c < engine.size; c++) {
        if (engine.board[r][c] !== EMPTY) continue;
        const move = evaluateMoveCandidate(engine,r,c,color,groups);
        if (!move || move.score < -25 || move.tags.includes('fill_eye')) continue;
        // Don't fill settled territory merely because the other side passed.
        // Keep local fights, eyes and captures even in enclosed regions.
        if (map[r][c] && !move.eye && !move.saved && !move.capturesCount &&
            !move.snapback && !move.atari.length) continue;
        candidates.push(move);
      }
    }
    candidates.sort((a,b) => b.score - a.score);
    return candidates.slice(0,count);
  }

  // Read continuous ataris on a particular chain. A defender can extend OR
  // capture an adjacent attacker. Three liberties, a ko or a search cutoff
  // are all inconclusive; never call an incomplete chase a forced capture.
  function readChase(game, r, c, depth, budget) {
    if (game.ko || !depth || --budget.nodes < 0) return null;
    const color = game.board[r][c];
    if (!color) return [];
    const target = game.getGroup(r,c);
    const defending = game.turn === color;
    if (target.liberties.size > (defending ? 1 : 2)) return null;
    const choices = new Set(target.liberties);
    if (defending) {
      const examined = new Set();
      for (const [y,x] of target.stones) {
        for (const [a,b] of game.neighbors(y,x)) {
          if (game.board[a][b] !== 3-color || examined.has(a*32+b)) continue;
          const enemy = game.getGroup(a,b);
          for (const [i,j] of enemy.stones) examined.add(i*32+j);
          if (enemy.liberties.size === 1) choices.add(enemy.liberties.values().next().value);
        }
      }
    }
    let longest = [];
    for (const key of choices) {
      const child = game.clone(), y = key >> 5, x = key % 32;
      const played = child.play(y,x);
      if (!played.ok) continue;
      // A final capture in a snapback can give back even more stones.
      if (!defending && !child.board[r][c] && !child.ko) {
        const attacker = child.getGroup(y,x);
        if (attacker.liberties.size === 1 && attacker.stones.length > played.captured.length) continue;
      }
      const line = readChase(child,r,c,depth-1,budget);
      if (line === null) {
        if (defending) return null;
        continue;
      }
      const pv = [{r:y,c:x,color:game.turn},...line];
      if (!defending) return pv;
      if (pv.length > longest.length) longest = pv;
    }
    return defending ? longest : null;
  }

  // For each root candidate, value a real chase more than a harmless atari.
  // Conversely, do not "save" a large block by extending it into a ladder.
  function tacticalReading(after, move, depth) {
    if (move.snapback) return {line:move.snapback.pv.slice(1), bonus:0};
    if (!depth || move.eye || after.ko) return {bonus:0};
    const budget = {nodes:depth*6};
    if (move.selfLibs === 2) {
      const trap = readChase(after,move.r,move.c,depth,budget);
      if (trap) {
        return {line:trap, danger:true,
          bonus:move.capturesCount*25 - move.selfSize*22 - move.score - 18};
      }
    }
    if (!move.atari.length) return {bonus:0};
    let best = {bonus:0}, seen = new Set();
    for (const [r,c] of after.neighbors(move.r,move.c)) {
      if (after.board[r][c] !== after.turn || seen.has(r*32+c)) continue;
      const target = after.getGroup(r,c);
      if (target.liberties.size !== 1) continue;
      for (const [i,j] of target.stones) seen.add(i*32+j);
      const line = readChase(after,r,c,depth,budget);
      if (line !== null && (!best.trapped || target.stones.length > best.trapped)) {
        best = {line, trapped:target.stones.length, bonus:42+target.stones.length*16};
      }
    }
    return best;
  }

  // Keep global alternatives for both sides and generate new local replies
  // near the last stone, including a chain's distant last liberty. The
  // branching factor and depth have fixed limits, even on a 19x19 board.
  function searchReplies(game, seeds, depth, width) {
    const {r,c} = game.lastMove, points = new Set(seeds);
    const groups = new Map();
    for (let y=Math.max(0,r-2);y<=Math.min(game.size-1,r+2);y++) {
      for (let x=Math.max(0,c-2);x<=Math.min(game.size-1,c+2);x++) {
        if (game.board[y][x] === EMPTY) points.add(y*32+x);
      }
    }
    for (const [i,j] of [[r,c],...game.neighbors(r,c)]) {
      if (!game.board[i][j] || groups.has(i*32+j)) continue;
      const chain = game.getGroup(i,j);
      for (const [a,b] of chain.stones) groups.set(a*32+b,chain);
      if (chain.liberties.size <= 3) {
        for (const p of chain.liberties) points.add(p);
      }
    }
    const moves = [];
    for (const key of points) {
      const y=key>>5, x=key%32;
      if (game.board[y][x]) continue;
      const move = evaluateMoveCandidate(game,y,x,game.turn,groups);
      if (move && move.score > 0 && !move.tags.includes('fill_eye')) moves.push(move);
    }
    moves.sort((a,b)=>b.score-a.score);
    let best = {net:0,pv:[]};
    for (const m of moves.slice(0,width)) {
      if (m.score <= best.net) break;
      const head = {r:m.r,c:m.c,color:game.turn};
      if (depth === 1 || m.snapback) {
        best = {net:m.score,pv:m.snapback?.pv || [head]};
        break;
      }
      const child = game.clone();
      child.play(m.r,m.c);
      const reply = searchReplies(child,seeds,depth-1,2);
      const net = m.score - reply.net*.66;
      if (net > best.net) best = {net,pv:[head,...reply.pv]};
    }
    return best;
  }

  // Return principal variations in board coordinates; never mutate the
  // live game. The search scores are move-order heuristics, not win rates.
  function analyzePosition(engine, diffLevel = 5, count = 3) {
    if (engine.over || count < 1) return [];
    const level = [1,2,3,4,5].includes(diffLevel) ? diffLevel : 2;
    const width = [0,6,5,5,6,8][level];
    const depth = [0,0,0,1,2,3][level];
    const chaseDepth = [0,0,4,9,17,31][level];
    const moves = getTopRecommendations(engine,engine.turn,width);
    const seeds = depth && moves.length ?
      moves.concat(getTopRecommendations(engine,3-engine.turn,width)).map(m=>m.r*32+m.c) : [];
    const result = [];
    for (const move of moves) {
      const after = engine.clone();
      after.play(move.r,move.c);
      const tactical = tacticalReading(after,move,chaseDepth);
      const reply = depth && !tactical.danger && !move.snapback
        ? searchReplies(after,seeds,depth,level === 5 ? 3 : 2)
        : {pv:[],net:0};
      const pv = [{r:move.r,c:move.c,color:engine.turn},...(tactical.line?.length ? tactical.line : reply.pv)];
      const net = move.score + tactical.bonus - reply.net*.66;
      result.push({...move, pv, net, trapped:tactical.trapped, danger:tactical.danger});
    }
    return result.filter(m => !m.danger || m.net > 0).sort((a,b)=>b.net-a.net).slice(0,count);
  }

  function styleBonus(move,style) {
    if (move.danger || move.tags.includes('self_atari')) return 0;
    if (style === 'attack') {
      return (move.atari.length ? 9 : 0) + (move.tags.includes('cut') ? 7 : 0) +
        (move.tags.includes('approach') || move.tags.includes('invasion') ? 8 : 0) +
        (move.pressed ? 5 : 0);
    }
    if (style === 'solid') {
      return (move.reinforced || move.saved || move.rescued ? 8 : 0) +
        (move.friendlyChains > 1 ? 6 : 0) + (move.selfLibs >= 4 ? 4 : 0) +
        (move.line === 3 && move.corner ? 5 : 0);
    }
    return 0;
  }

  function chooseAIMove(engine, diffLevel = 2, style = 'balanced') {
    const top = analyzePosition(engine,diffLevel,6);
    if (!top.length || (engine.passes && top[0].score < 0)) return {pass:true};
    // Style breaks close calls only. Do not sacrifice a big capture, eye
    // or rescue just to make an opponent seem more aggressive or cautious.
    const rate = m => m.net + Math.min(14,styleBonus(m,style));
    if (style === 'solid' || style === 'attack') top.sort((a,b)=>rate(b)-rate(a));
    if (diffLevel <= 3) {
      const spread = [0,42,21,9][diffLevel];
      const pool = top.slice(0,[0,6,3,2][diffLevel]).filter(m=>rate(top[0])-rate(m) <= spread);
      if (diffLevel === 3 && Math.random() < .5) return top[0];
      return pool[Math.floor(Math.random()*pool.length)] || top[0];
    }
    return top[0];
  }

  function buildTeachingExplanation(ev, color, size, mode = 'beginner', preview = false) {
    if (!ev || mode === 'silent') return null;
    const who = color === BLACK ? '黑棋' : '白棋';
    const other = color === BLACK ? '白棋' : '黑棋';
    const pos = coordStr(ev.r, ev.c, size);
    const point = key => coordStr(Math.floor(key / 32), key % 32, size);
    const has = tag => ev.tags.includes(tag);
    const action = preview ? `${who}下在这里，可以` : who;
    const risk = preview ? `${who}下在这里，会` : who;
    const explain = (tag, plain, advanced, level = 'good') => ({
      tag: `${pos} · ${tag}`, level, text: mode === 'advanced' ? advanced : plain
    });
    const libs = ev.selfLibs;
    if (ev.snapback) {
      const {cost,gain,pv} = ev.snapback;
      const at = coordStr(pv[1].r,pv[1].c,size);
      const repeated = pv.length > 3;
      return explain(repeated ? '连环扑' : '倒扑',
        `${action}先送吃。若${other}在 ${at} 提子，${repeated ? '再回到 ' + pos + ' 送一次。对方继续提，' : ''}就能在 ${pos} 吃回 ${gain} 子。`,
        `${action}利用对方气紧，若对方从 ${at} 提起并一路应下，可弃 ${cost} 子反提 ${gain} 子。`);
    }
    if (has('ko')) {
      const at = point(ev.lastLiberty);
      return explain('打劫',
        `${action}吃掉一子。${other}不能马上在 ${at} 吃回来，要先下在别处。`,
        `${action}提劫。${other}须先在别处找劫材，若对方应劫，才可在 ${at} 回提。`);
    }
    if (has('self_atari')) {
      const at = point(ev.lastLiberty);
      const intro = ev.capturesCount ? `${action}吃掉 ${ev.capturesCount} 子，但自己也` : risk;
      return explain('只剩一口气',
        `${intro}只剩一口气。${other}下一手就能在 ${at} 吃掉这 ${ev.selfSize} 子。`,
        `${risk}自紧至一气。${other}可在 ${at} 提掉 ${ev.selfSize} 子，先算清弃子能否换来好处。`, 'warn');
    }
    if (has('capture')) {
      if (ev.rescued) return explain('提子救棋',
        `${action}吃掉 ${ev.capturesCount} 子。空出来的位置也给旁边的 ${ev.rescued} 颗${who}多添了气。`,
        `${action}提掉 ${ev.capturesCount} 子，顺便给旁边被打吃的 ${ev.rescued} 子解围。`);
      return explain('提子',
        `${action}堵住最后一口气，吃掉 ${ev.capturesCount} 子。再数一数，刚下的这块棋有 ${libs} 口气。`,
        `${action}提掉 ${ev.capturesCount} 子，本块还剩 ${libs} 气。${libs === 2 ? '留意对方再打吃。' : '再看附近有无断点需要补。'}`);
    }
    if (has('save_atari')) {
      return explain('救棋',
        `${action}救出只剩一口气的 ${ev.saved} 子。连起来后共有 ${libs} 口气，对方暂时吃不掉。`,
        `${action}${has('connect') ? '接回' : '长出'}被打吃的 ${ev.saved} 子，增至 ${libs} 气。${libs === 2 ? '再算对方能否连续打吃。' : '可转看别处的急所。'}`);
    }
    if (has('atari')) {
      const [[key, count], second] = ev.atari;
      const at = point(key);
      if (ev.trapped && ev.pv?.length >= 5) {
        const [,response,follow] = ev.pv;
        const next = coordStr(response.r,response.c,size), block = coordStr(follow.r,follow.c,size);
        return explain('连续打吃',
          `${action}先堵住一边。若${other}下在 ${next}，再从 ${block} 追，留意它能不能多出第三口气。`,
          `${action}连续打吃。试算 ${next}、${block} 这条变化，留意沿途的接应和反打。`);
      }
      if (second) {
        const next = point(second[0]);
        return explain('双打吃',
          `${action}让对方两处棋都只剩一口气。看看 ${at} 和 ${next}，对方能同时救两边吗？`,
          `${action}双打吃，${at} 和 ${next} 都可提。先看对方能否反打或接回。`);
      }
      return explain('打吃',
        `${action}让对方 ${count} 子只剩一口气，这叫“打吃”。看看${other}能不能从 ${at} 逃出去。`,
        `${action}打吃 ${count} 子，最后一气在 ${at}。接着算对方长出或反打的变化。`);
    }
    if (ev.eye) {
      const { name, ends } = ev.eye;
      if (ev.eye.junction) {
        const where = ends.map(([r,c]) => coordStr(r,c,size)).join('、');
        const detail = ends.length === 1 ? `${where} 成了一只眼，剩下三个空点还能再做眼。` :
          `${where} 这些空点各自成眼。`;
        if (has('make_eyes')) return explain(name + '做活',
          `${action}把里面的空点隔开。${detail}`,
          `${action}占${name}要点，把 ${where} 与其他眼位分开。`);
        return explain(name + '破眼',
          `${action}先占几条路交会的地方。${other}原本可以用这里把空点隔开，做出两只眼。`,
          `${action}点入${name}的要点。对方没有外气，继续紧气时要算双方的公气。`);
      }
      const [a,b] = ends.map(([r,c]) => coordStr(r,c,size));
      const where = name === '直三' ? '中间' : '拐角';
      if (has('make_eyes')) return explain(name + '做活',
        `${action}把三个空点隔开。${a} 和 ${b} 各是一只眼，${other}不能直接下进去。`,
        `${action}占住${name}的${where}，在 ${a} 和 ${b} 做出两只真眼。`);
      return explain(name + '破眼',
        `${action}抢占三个空点的${where}。${other}没法再从这里把空地分成两只眼。`,
        `${action}点入${name}的${where}。${other}没有外气，若从 ${a} 或 ${b} 紧气，自己也只剩一气。`);
    }
    if (has('fill_eye')) {
      return explain('填眼',
        `${risk}填掉自己围住的空点。这样的空点可以做“眼”，通常要留着保护这块棋。`,
        `${risk}自填眼位，缩小眼形。除非有对杀等具体需要，先考虑别处。`, 'warn');
    }
    if (has('cut')) {
      const nearby = point(ev.weakNeighbor);
      if (has('connect')) return explain('连接与分断',
        `${action}把自己的 ${ev.friendlyChains} 块棋接起来，也挡住了${other}的连接。连好后共有 ${libs} 口气。`,
        `${action}连络己方，同时分断对方。${nearby} 一带的${other}还剩 ${ev.enemyLibs} 气。`);
      if (libs === 2) return explain('分断',
        `${action}挡住${other}的连接，但自己这块也只有两口气。点一下刚下的棋子，找找能往哪里走。`,
        `${action}切断${other}，断子仅剩两气。先算对方能否反打，再考虑进攻。`, 'amber');
      return explain('分断',
        `${action}隔开对方的 ${ev.enemyChains} 块棋。${nearby} 这块还剩 ${ev.enemyLibs} 口气，${ev.enemyLibs === 2 ? '再堵一口就能打吃。' : '看看它能不能从别处连回来。'}`,
        `${action}抢占断点，断子有 ${libs} 气。比较攻击 ${nearby} 一带与补强自身的价值。`);
    }
    if (has('connect')) {
      return explain('连接',
        `${action}把 ${ev.friendlyChains} 块棋连在一起。它们现在共用 ${libs} 口气，相同的空点只算一次。`,
        `${action}补断，${ev.friendlyChains} 块棋连成一块，共 ${libs} 气。${libs === 2 ? '仍要防对方紧气。' : '再看有无其他断点。'}`);
    }
    if (has('reinforce')) {
      return explain('补气',
        `${action}给只有两口气的 ${ev.reinforced} 颗棋子补气，连起来后共有 ${libs} 口气。`,
        `${action}补强薄棋，增加到 ${libs} 气，减少被连续打吃的危险。`);
    }
    if (has('boundary')) {
      return explain('沿边收官',
        `${action}沿边挡住对方。想一想，如果让对方先占这里，哪边会少围到地？`,
        `${action}封住边界。本块有 ${libs} 气，再算对方能否从旁边扳进来。`);
    }
    if (has('empty_tri')) {
      return explain('空三角',
        `${risk}挤在一个小方格的三个角上。试着往外走一格，比较哪种走法的气更多。`,
        `${risk}形成空三角，本块有 ${libs} 气。若无紧迫战斗，可比较向外伸展的效率。`, 'amber');
    }
    if (has('press')) {
      return explain('贴近对方',
        `${action}紧贴${other}，堵住它一口气。${who}这块还有 ${libs} 口气，对方相邻的棋还剩 ${ev.enemyLibs} 口气。`,
        `${action}贴身紧气。己方 ${libs} 气，对方 ${ev.enemyLibs} 气，留意接下来谁能先打吃。`);
    }
    if (has('tiger')) {
      const at = point(ev.tigerPoint);
      return explain('虎口',
        `${action}从三面围住 ${at}，这叫“虎口”。如果对方钻进来，先看它还能往哪里走。`,
        `${action}在 ${at} 围成虎口。看对方能否先打吃，利用虎口附近的断点。`);
    }
    if (has('extend')) {
      const gain = libs - ev.previousLibs;
      if (gain > 0) return explain('长气',
        `${action}紧挨着自己的棋往外走。这块棋从 ${ev.previousLibs} 口气变成 ${libs} 口气，多了 ${gain} 口。`,
        `${action}长出，增加 ${gain} 气。现在这 ${ev.selfSize} 子共有 ${libs} 气。`);
      return explain('紧挨着下',
        `${who}原来有 ${ev.previousLibs} 口气，下在这里后有 ${libs} 口。看看往更开阔的地方走，能不能多几口气。`,
        `${who}此处长出不增气，本块 ${libs} 气。可对比跳出或抢占其他要点。`, 'amber');
    }
    if (has('invasion')) {
      return explain('点三三',
        `${action}钻进对方的角里。从两条边数过来都是第三路，接着看对方从哪边挡。`,
        `${action}点入三三，争取角地。对方挡住一侧时，考虑从另一侧爬出。`);
    }
    if (has('star') && ev.line > 4) {
      return explain('天元',
        `${action}占住棋盘正中央，叫“天元”。这里能向四面走，围地却比角上更费子。`,
        `${action}占天元，便于接应四周。若角部尚空，可比较占角与中腹的价值。`);
    }
    if ((has('star') && ev.corner) || has('corner')) {
      const where = (ev.r < size / 2 ? '上' : '下');
      const name = (ev.c < size / 2 ? '左' : '右') + where + '角';
      const free = ev.openCorners.map(([r, c]) => coordStr(r, c, size));
      let next = '借两条边围地更省子。也可以看看另外三个角。';
      if (free.length === 2) next = `另两个角还空着，比较一下 ${free[0]} 和 ${free[1]} 附近的下法。`;
      if (free.length === 1) next = `还剩一个空角，看看 ${free[0]} 附近，能不能先占住那里？`;
      if (!free.length) next = '四个角都有棋了。看看哪条边最空，试着沿边展开。';
      return explain(has('star') ? '角上星位' : '占角',
        `${action}占住${name}。${next}`,
        `${action}占据${name}${has('star') ? '星位' : '要点'}，${ev.line === 3 ? '偏重实地' : '兼顾两翼发展'}。${free.length ? '再比较守角和抢空角。' : '接着比较守角和拆边。'}`);
    }
    if (has('first_line') || has('second_line')) {
      const edgeName = has('first_line') ? '第一路' : '第二路';
      return explain(edgeName,
        `${who}选的点在${edgeName}，很靠边。如果附近没有棋要救，试试往里一两格，能围到更多地方。`,
        `${who}选在${edgeName}。若无死活或收官需要，布局时可优先比较三、四路。`, 'amber');
    }
    if (has('approach')) {
      return explain('斜向靠近',
        `${action}从斜角靠近对方。斜着挨在一起不会堵住气，要走到上下左右才行。`,
        `${action}从斜角逼近，还未直接紧气。下一手比较贴身施压与向外展开。`);
    }
    if (has('diagonal') || has('jump')) {
      const diagonal = has('diagonal');
      return explain(diagonal ? '斜着走' : '隔一路跳',
        `${action}${diagonal ? '斜着走一步' : '隔一个空点往外跳'}。两边还没连上，留意对方会不会从中间插进来。`,
        `${action}${diagonal ? '小尖' : '单关跳'}，兼顾联络与出头。留意对方${diagonal ? '从两侧扳断' : '从中间冲断'}的机会。`);
    }
    if (has('side') || has('star')) {
      const low = ev.line === 3;
      return explain(low ? '第三路' : '第四路',
        `${action}沿边展开。从边上往里数，第三路方便围地，第四路方便往中间发展。`,
        `${action}在${low ? '三路争取边空' : '四路兼顾中腹'}。再看两侧哪边更值得扩张。`);
    }
    return explain('走向中间',
      `${action}走到棋盘中间，这颗子有 ${libs} 口气。看看附近有没有自己的棋可以接应。`,
      `${action}向中腹展开，单子有 ${libs} 气。留意周围的联络与分断。`);
  }

  return { GoEngine, EMPTY, BLACK, WHITE, COLS, coordStr, getStarPoints, emptyCorners, evaluateMoveCandidate, getTopRecommendations, buildTeachingExplanation, chooseAIMove, analyzePosition };
}

if (typeof module !== 'undefined') module.exports = createGoCore();
