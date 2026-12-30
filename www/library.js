function createGameLibrary(core) {
  const {GoEngine, BLACK, WHITE, coordStr} = core;
  const sizes = [9,13,19];
  const maxSize = 512 * 1024;

  // Read a single linear game. SGF text fields can contain escaped brackets,
  // semicolons, and even entire game trees. Only moves enter the local record.
  function parseSGF(text) {
    if (typeof text !== 'string' || text.length > maxSize) throw Error('棋谱太大了，请选 512 KB 以内的单局 SGF。');
    let i = 0, game, komi;
    const moves = [];
    const fail = message => { throw Error(message || `第 ${i+1} 个字符附近的 SGF 格式有误，请检查括号和分号。`); };
    function skip() { while (i < text.length && /\s/.test(text[i])) i++; }
    function value() {
      if (text[i++] !== '[') fail();
      let s = '';
      while (i < text.length) {
        const ch = text[i++];
        if (ch === ']') return s;
        if (ch !== '\\') { s += ch; continue; }
        if (i >= text.length) fail();
        const escaped = text[i++];
        if (escaped !== '\r' && escaped !== '\n') s += escaped;
        else if (escaped === '\r' && text[i] === '\n') i++;
      }
      fail('棋谱缺少右方括号 ]，请检查内容是否完整。');
    }
    function node() {
      const props = new Map();
      i++;
      skip();
      while (i < text.length && /[A-Z]/.test(text[i])) {
        const start = i;
        while (i < text.length && /[A-Z]/.test(text[i])) i++;
        const key = text.slice(start,i);
        if (props.has(key)) fail('同一节点出现了重复属性，请检查棋谱。');
        if (['AB','AW','AE','HA','PL'].includes(key)) fail('暂不支持让子、摆设棋子或指定先手的棋谱。可用「自由摆棋」还原局面。');
        if (game && ['GM','SZ','FF','KM'].includes(key)) fail('棋盘大小、贴目和格式只能在开头设置。');
        skip();
        props.set(key,value());
        skip();
        if (text[i] === '[' && ['B','W','GM','SZ','FF','KM'].includes(key)) fail('一个落子或棋局设置只能有一个值。');
        while (text[i] === '[') { value(); skip(); }
      }
      return props;
    }
    skip();
    if (text[i++] !== '(') fail('请粘贴完整的 SGF 棋谱，开头是 (;。');
    skip();
    while (text[i] === ';') {
      const p = node();
      if (!game) {
        if (p.has('GM') && p.get('GM').trim() !== '1') fail('仅支持围棋 SGF 棋谱。');
        if (p.has('FF') && !/^[34]$/.test(p.get('FF').trim())) fail('仅支持 FF[3] 或 FF[4] 格式的棋谱。');
        const size = (p.get('SZ') ?? '19').trim();
        if (!sizes.some(n => String(n) === size)) fail('仅支持 9、13 或 19 路方形棋盘。');
        game = new GoEngine(Number(size));
        if (p.has('KM')) {
          const km = p.get('KM').trim();
          if (!/^[+-]?\d+(?:\.\d+)?$/.test(km) || !Number.isFinite(Number(km))) fail('贴目格式有误。');
          komi = Number(km);
        }
      }
      const black = p.has('B');
      if (!black && !p.has('W')) continue;
      const step = `第 ${moves.length+1} 手`;
      if (moves.length >= 1200) fail('单局最多支持 1200 手。');
      if (game.over) fail(`${step}之前双方已连续停手，暂不支持终局后继续下棋。`);
      if (black && p.has('W')) fail(`${step}包含黑白两手，请用分号分开。`);
      if (game.turn !== (black ? BLACK : WHITE)) fail(`${step}应由${black ? '白' : '黑'}棋落子。仅支持黑先、双方轮流下的棋谱。`);
      const xy = p.get(black ? 'B' : 'W').trim();
      let point = -1;
      if (xy === '' || xy === 'tt') game.pass();
      else {
        const c = xy.charCodeAt(0)-97, r = xy.charCodeAt(1)-97;
        if (xy.length !== 2 || !game.inBounds(r,c)) fail(`${step}坐标有误，请检查棋盘大小和落点。`);
        const played = game.play(r,c);
        if (!played.ok) fail(`${step}（${coordStr(r,c,game.size)}）${played.reason}`);
        point = r*32 + c;
      }
      moves.push([point,game.estimateTerritory().winRateB]);
    }
    if (text[i] === '(') fail('这份棋谱包含分支。请先导出一条变化，再单独导入。');
    if (text[i++] !== ')') fail();
    skip();
    if (i !== text.length) fail('只支持一局完整的 SGF，末尾不能包含其他棋谱或文本。');
    if (!moves.length) fail('没有找到落子记录。请导入至少有一手棋的棋谱。');
    const match = {
      gameConfig:{size:game.size,mode:'local',diff:3,playerColor:BLACK,style:'balanced'},
      lines:[{parent:-1,fork:0,moves}],activeBranchIdx:0,currentStep:moves.length
    };
    const standard = game.size === 9 ? 5.5 : 7.5;
    return {match, notice:komi != null && komi !== standard ? `原谱贴 ${komi} 目，游戏按贴 ${standard} 目重新估算。` : ''};
  }

  // Verify an archived record before handing it to the live board. A fork can
  // start before its own parent diverged, so retain shared prefixes as well.
  function checkMatch(match) {
    const {gameConfig:{size,mode,diff,playerColor},lines,activeBranchIdx,currentStep} = match;
    function check(ok) { if (!ok) throw Error('存档数据不完整。'); }
    check(sizes.includes(size) && ['local','ai','tutor'].includes(mode) &&
      [1,2,3,4,5].includes(diff) && [BLACK,WHITE].includes(playerColor) && Array.isArray(lines));
    const branches = [];
    for (const {parent,fork,moves} of lines) {
      check(Array.isArray(moves) && Number.isInteger(fork) && fork >= 0 && Number.isInteger(parent));
      if (branches.length) check(parent >= 0 && parent < branches.length && fork < branches[parent].length);
      else check(parent === -1 && fork === 0);
      const line = branches.length ? branches[parent].slice(0,fork+1) : [new GoEngine(size)];
      for (const move of moves) {
        check(Array.isArray(move) && (move.length === 2 || move.length === 3));
        const [point,rate,other] = move;
        check(Number.isInteger(rate) && rate >= 0 && rate <= 100 && Number.isInteger(point));
        const game = line[line.length-1].clone();
        if (move.length === 3) check(Number.isInteger(other) && game.isLegal(Math.floor(other/32),other%32).ok);
        check((point === -1 ? game.pass() : game.play(Math.floor(point/32),point%32)).ok);
        line.push(game);
      }
      branches.push(line);
    }
    check(Number.isInteger(activeBranchIdx) && Number.isInteger(currentStep) && branches[activeBranchIdx]?.[currentStep]);
  }

  function archive(storage,key) {
    function list() {
      const records = JSON.parse(storage.getItem(key) ?? '[]');
      if (!Array.isArray(records)) throw Error('无法读取棋局存档。');
      return records;
    }
    function write(records) {
      storage.setItem(key,JSON.stringify(records));
    }
    function save(match,name) {
      const records = list();
      const encoded = JSON.stringify(match);
      // Never overwrite different lines, or silently evict the oldest match.
      const existing = records.find(row => JSON.stringify(row.match) === encoded);
      if (existing) return existing;
      const row = {name,match,created:Date.now()};
      records.unshift(row);
      write(records);
      return row;
    }
    function change(row,name) {
      const records = list();
      const idx = records.findIndex(item => JSON.stringify(item) === JSON.stringify(row));
      if (idx === -1) throw Error('存档已在别处更改，请重新打开。');
      if (name === null) records.splice(idx,1);
      else records[idx].name = name;
      write(records);
    }
    return {list,save,change};
  }

  function sandbox(source) {
    let game;
    const undo = [];
    function copy(from) {
      const next = from.clone();
      if (next.over) { next.over = false; next.passes = 0; }
      return next;
    }
    game = copy(source);
    function replace(next) {
      undo.push(game);
      if (undo.length > 256) undo.shift();
      game = next;
    }
    function edit(turn,r,c,color) {
      if (r != null && game.board[r][c] === color) return;
      const next = new GoEngine(game.size);
      next.board = game.board.map(row => row.slice());
      next.turn = turn;
      if (r != null) next.board[r][c] = color;
      replace(next);
    }
    function warning() {
      const seen = new Set();
      for (let r=0; r<game.size; r++) for (let c=0; c<game.size; c++) {
        const color = game.board[r][c];
        if (!color || seen.has(r*32+c)) continue;
        const group = game.getGroup(r,c);
        if (!group.liberties.size) return `${coordStr(r,c,game.size)} 的${color === BLACK ? '黑' : '白'}棋已经没气。请先擦掉死子，或给它留一口气。`;
        for (const [y,x] of group.stones) seen.add(y*32+x);
      }
      return '';
    }
    function play(r,c) {
      const reason = warning();
      if (reason) return {ok:false,reason};
      const next = game.clone();
      const result = next.play(r,c);
      if (result.ok) replace(next);
      return result;
    }
    return {
      get game() { return game; }, get canUndo() { return undo.length > 0; },
      put:(r,c,color) => edit(game.turn,r,c,color),
      turn:color => { if (game.turn !== color) edit(color); },
      undo:() => { if (undo.length) game = undo.pop(); },
      reset:n => replace(new GoEngine(n)), load:live => replace(copy(live)),
      warning, play
    };
  }
  return {parseSGF,checkMatch,archive,sandbox,maxSize};
}

function setupGameLibrary({$,core,engine,GoBoardRenderer,openModal,closeModal,toast,key,capture,restore,sound}) {
  const api = createGameLibrary(core);
  const records = () => api.archive(localStorage,key+'_library');
  const modeName = {local:'双人对弈',ai:'人机对弈',tutor:'AI 教学'};
  document.body.insertAdjacentHTML('beforeend',`
    <div class="modal-mask" id="modalLibrary">
      <div class="modal-box">
        <div class="modal-head">
          <div class="modal-title">棋局存档</div>
          <button class="icon-btn" data-close="modalLibrary" aria-label="关闭棋局存档">✕</button>
        </div>
        <p class="lib-note">开新局或恢复其他棋局时，会自动保留当前进度和所有变化。存档只在本机，清除浏览数据前请先导出棋谱。</p>
        <div class="lib-actions">
          <button id="saveCurrent" class="mini-btn primary">保存当前棋局</button>
          <button id="showImport" class="mini-btn" aria-expanded="false" aria-controls="sgfImport">导入 SGF</button>
        </div>
        <div id="sgfImport" hidden>
          <p class="lib-note">支持 9、13、19 路单局主线，黑先，最多 1200 手。仅保留落子与停手，按本游戏规则重新估算，导入后可双人复盘。</p>
          <textarea class="sgf-area" id="sgfInput" aria-label="粘贴 SGF 棋谱" spellcheck="false" placeholder="在这里粘贴棋谱，如 (;GM[1]SZ[9];B[cc];W[gg])"></textarea>
          <input type="file" id="sgfFile" accept=".sgf,.txt,application/x-go-sgf,text/plain" hidden>
          <div class="lib-actions">
            <button class="mini-btn" id="chooseSGF">选本地文件</button>
            <button class="mini-btn primary" id="importSGF">存入列表</button>
          </div>
        </div>
        <div id="libStatus" role="status"></div>
        <div id="libRecords"></div>
      </div>
    </div>
    <div class="modal-mask" id="modalSandbox">
      <div class="modal-box">
        <div class="modal-head">
          <div class="modal-title">自由摆棋</div>
          <button class="icon-btn" data-close="modalSandbox" aria-label="关闭自由摆棋">✕</button>
        </div>
        <div class="lib-actions" id="sbSetup">
          <select id="sbSize" aria-label="选择新棋盘大小">
            <option value="9">9 路</option><option value="13">13 路</option><option value="19">19 路</option>
          </select>
          <button id="sbLoad">复制实战</button>
          <button id="sbClear">清空</button>
          <button id="sbUndo">撤销</button>
        </div>
        <div class="seg-group" id="sbTools" role="group" aria-label="选择摆棋工具或试下">
          <button class="seg-btn" data-tool="1">摆黑</button>
          <button class="seg-btn" data-tool="2">摆白</button>
          <button class="seg-btn" data-tool="0">擦除</button>
          <button class="seg-btn" data-tool="play">试下</button>
        </div>
        <canvas id="sbCanvas" aria-label="自由摆棋棋盘"></canvas>
        <div class="lib-actions" id="sbControls">
          <div class="seg-group" role="group" aria-label="选择轮到哪方">
            <button class="seg-btn" data-turn="1">黑走</button>
            <button class="seg-btn" data-turn="2">白走</button>
          </div>
          <button class="mini-btn primary" id="sbAnalyze">AI 分析</button>
        </div>
        <div id="sbChoices" class="lib-actions"></div>
        <div id="sbStatus" role="status"></div>
        <p class="lib-note">只在这里试下，不改实战棋谱。刷新页面后试下记录会清空。</p>
      </div>
    </div>`);

  const status = (message,error=false) => {
    $('libStatus').textContent = message;
    $('libStatus').classList.toggle('lib-error',error);
  };
  const saveError = '无法写入存档，请检查浏览器存储权限和剩余空间。';
  function archiveCurrent(manual=false) {
    try {
      const match = capture();
      if (!match.lines.some(line => line.moves.length)) {
        if (manual) status('棋盘还是空的，先下一手再保存。');
        return true;
      }
      const row = records().save(match,(manual ? '手动保存' : '自动保存')+' · '+modeName[match.gameConfig.mode]);
      if (manual) {
        showList();
        status(`当前棋局已保存到「${row.name}」。`);
      }
      return true;
    } catch {
      if (manual) { status(saveError,true); return false; }
      return window.confirm(saveError+' 继续会丢失未保存的进度，仍要切换吗？');
    }
  }
  function resume(row) {
    try { api.checkMatch(row.match); }
    catch { status('这份存档不完整或含有非法落子，当前棋局已保留。',true); return; }
    if (!archiveCurrent()) return;
    if (!restore(row.match)) { status('暂时无法恢复这份存档。',true); return; }
    closeModal('modalLibrary');
    toast('已恢复「'+row.name+'」');
  }
  function change(row,name) {
    try { records().change(row,name); }
    catch { status('无法更新存档。请重新打开列表，并检查本机存储。',true); return; }
    showList();
    status(name === null ? '已删除这份存档。' : '已更新存档名称。');
  }
  function showList() {
    const list = $('libRecords');
    list.replaceChildren();
    let rows;
    try { rows = records().list(); }
    catch { status('无法读取存档，请检查本机存储权限。',true); return; }
    if (!rows.length) { list.textContent = '还没有存档。可以保存当前棋局，或导入一份 SGF 棋谱。'; return; }
    for (const row of rows) {
      const card = document.createElement('div');
      card.className = 'lib-record';
      card.innerHTML = `<strong></strong><div class="lib-note"></div>
        <div class="lib-actions"><button class="lib-restore">恢复</button><button>改名</button><button class="lib-error">删除</button></div>`;
      const title = card.querySelector('strong');
      const meta = card.querySelector('.lib-note');
      const [load,rename,remove] = card.querySelectorAll('button');
      const match = row?.match;
      const name = String(row?.name || '未命名棋局');
      title.textContent = name;
      const line = match?.lines?.[match.activeBranchIdx];
      const created = new Date(row?.created).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
      meta.textContent = line && match.gameConfig ?
        `${match.gameConfig.size} 路 · 第 ${match.currentStep}/${line.fork + line.moves?.length} 手 · ${match.lines.length-1} 个变化 · ${created}` :
        '这份存档不完整。';
      load.onclick = () => resume(row);
      rename.onclick = () => {
        const input = document.createElement('input');
        input.type = 'text';
        input.value = name;
        input.maxLength = 32;
        input.setAttribute('aria-label','新存档名称');
        title.replaceWith(input);
        input.focus();
        input.select();
        load.textContent = '确定';
        load.onclick = () => {
          const text = input.value.trim();
          if (!text || text.length>32) { status('请填写 1 到 32 个字的名称。',true); input.focus(); return; }
          change(row,text);
        };
        rename.textContent = '取消';
        rename.onclick = () => { showList(); status(''); };
        input.onkeydown = event => {
          if (event.key === 'Enter' && !event.isComposing) load.click();
          if (event.key === 'Escape') { event.stopPropagation(); rename.click(); }
        };
      };
      remove.onclick = () => {
        if (window.confirm(`删除「${name}」和其中的全部变化吗？删除后无法恢复。`)) change(row,null);
      };
      list.append(card);
    }
  }
  function revealImport(visible) {
    $('showImport').setAttribute('aria-expanded',visible);
    $('sgfImport').hidden = !visible;
    if (visible) $('sgfInput').focus();
    status('');
  }
  function open() {
    revealImport(false);
    showList();
    openModal('modalLibrary');
  }
  $('btnLibrary').onclick = open;
  $('saveCurrent').onclick = () => archiveCurrent(true);
  $('showImport').onclick = () => revealImport($('sgfImport').hidden);
  $('chooseSGF').onclick = () => $('sgfFile').click();
  $('sgfFile').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    $('sgfInput').value = '';
    if (file.size > api.maxSize) return status('请选择 512 KB 以内的 SGF 文件。',true);
    try {
      $('sgfInput').value = await file.text();
      status('已读取本地文件。点「存入列表」检查并保存。');
    } catch { status('读取失败，请粘贴棋谱文本后再试。',true); }
  };
  $('importSGF').onclick = () => {
    let data;
    try { data = api.parseSGF($('sgfInput').value); }
    catch (error) { status(error.message,true); return; }
    try {
      const row = records().save(data.match,'SGF 导入 · 双人复盘');
      revealImport(false);
      $('sgfInput').value = '';
      showList();
      status(`「${row.name}」已在列表中，点「恢复」即可打开。${data.notice}`);
      $('showImport').focus();
    } catch { status(saveError,true); }
  };

  // Trial play always uses a clone and its own worker, even while the live
  // opponent is paused. Only the explicit copy action reads the live board.
  const analysis = createAnalysis(core);
  let box, tool, hints = [], selected = 0, generation = 0;
  const canvas = $('sbCanvas');
  const renderer = new GoBoardRenderer(canvas,() => box.game.size);
  const colorName = turn => turn === core.BLACK ? '黑' : '白';
  function redraw() {
    if (!box || !canvas.clientWidth) return;
    renderer.resize();
    renderer.render(box.game,{hints,selectedHint:selected});
  }
  function sync(message) {
    generation++;
    analysis.stop();
    hints = [];
    $('sbChoices').replaceChildren();
    $('sbAnalyze').disabled = false;
    $('sbSize').value = box.game.size;
    $('sbUndo').disabled = !box.canUndo;
    for (const button of $('modalSandbox').querySelectorAll('[data-tool],[data-turn]')) {
      const active = button.dataset.tool === tool || Number(button.dataset.turn) === box.game.turn;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',active);
    }
    const tip = tool === 'play' ? `轮到${colorName(box.game.turn)}棋。点空位试下，双方轮流走。` :
      (tool === '0' ? '点棋子擦除。' : `点棋盘摆${colorName(Number(tool))}子，可以替换原有棋子。`)+'摆好后点「试下」。';
    $('sbStatus').textContent = (message || '')+tip;
    redraw();
  }
  function showHint(idx) {
    selected = idx;
    const explanation = core.buildTeachingExplanation(hints[idx],box.game.turn,box.game.size,'beginner',true);
    $('sbStatus').textContent = explanation.tag+'。'+explanation.text+' 点棋盘试下。';
    [...$('sbChoices').children].forEach((btn,i) => btn.setAttribute('aria-pressed',i === selected));
    redraw();
  }
  $('sbAnalyze').onclick = async () => {
    const warning = box.warning();
    if (warning) { $('sbStatus').textContent = warning; return; }
    tool = 'play';
    sync();
    $('sbAnalyze').disabled = true;
    $('sbStatus').textContent = `正在为${colorName(box.game.turn)}棋比较落点…`;
    const token = generation;
    const results = await analysis.run(box.game,5,true);
    if (token !== generation) return;
    $('sbAnalyze').disabled = false;
    if (!results?.length) {
      $('sbStatus').textContent = results ? '暂时没有合适的推荐点，可以检查双方还有没有需要救的棋。' : '分析中断，请再试一次。';
      return;
    }
    hints = results;
    hints.forEach(({r,c},i) => {
      const choice = document.createElement('button');
      choice.textContent = `${i+1} · ${core.coordStr(r,c,box.game.size)}`;
      choice.onclick = () => showHint(i);
      $('sbChoices').append(choice);
    });
    showHint(0);
  };
  $('sbTools').onclick = event => {
    const next = event.target.closest('[data-tool]')?.dataset.tool;
    if (next) { tool = next; sync(); }
  };
  $('sbControls').onclick = event => {
    const turn = event.target.closest('[data-turn]')?.dataset.turn;
    if (turn) { box.turn(Number(turn)); sync(); }
  };
  $('sbSize').onchange = () => { box.reset(Number($('sbSize').value)); renderer.cursor = null; tool = '1'; sync('已换空棋盘，可撤销。'); };
  $('sbClear').onclick = () => { box.reset(box.game.size); tool = '1'; sync('已清空，可撤销。'); };
  $('sbLoad').onclick = () => { box.load(engine); renderer.cursor = null; tool = 'play'; sync('已复制实战局面。'); };
  $('sbUndo').onclick = () => { box.undo(); renderer.cursor = null; sync(); };
  canvas.onclick = event => {
    const pt = renderer.pointFromEvent(event);
    if (!pt) return;
    const {r,c} = pt;
    const {game} = box;
    if (tool !== 'play') {
      box.put(r,c,Number(tool));
      if (tool !== '0' && game !== box.game) sound?.(r,c,game.size,0);
      sync();
      return;
    }
    const result = box.play(r,c);
    if (!result.ok) { $('sbStatus').textContent = result.reason; return; }
    sound?.(r,c,game.size,result.captured.length);
    sync(`${colorName(game.turn)}棋下在 ${core.coordStr(r,c,game.size)}${result.captured.length ? `，提了 ${result.captured.length} 子` : ''}。`);
  };
  $('btnSandbox').onclick = () => {
    openModal('modalSandbox');
    if (!box) {
      box = api.sandbox(engine);
      tool = engine.lastMove ? 'play' : '1';
      sync(engine.lastMove ? '已复制实战局面。' : '');
    } else sync('保留了上次的摆棋。');
  };
  window.addEventListener('resize',redraw);
  return {open,archiveCurrent};
}

if (typeof module !== 'undefined') module.exports = createGameLibrary;
