// Teaching has its own disposable board and worker. Only the explicit
// “选中” action hands a point back to the real game's confirmation flow.
function createTeaching({$, core, engine, prefs, save, drawBoard, refresh, select, exit, reveal}) {
  const {coordStr,BLACK} = core;
  const service = createAnalysis(core,createGoTutor,createTurning);
  const {strategy} = createGoTutor(core);
  const plans = new WeakMap();
  const point = m => m.pass ? '停手' : coordStr(m.r,m.c,engine.size);
  const color = m => m.color === BLACK ? '黑' : '白';
  const same = (a,b) => a?.r === b?.r && a?.c === b?.c && !!a?.pass === !!b?.pass;
  let subject = null, route = null, timer = null, speed = 1;

  function pause() {
    if (route) route.follow = false;
    clearTimeout(timer);
    timer = null;
    $('autoRoute').innerHTML = goIcon('play');
    $('autoRoute').setAttribute('aria-label', '自动播放');
  }
  function discard() {
    pause();
    if (subject?.waiting || route) service.stop();
    route = subject = null;
  }

  const levels = new WeakMap();
  const isDirect = () => prefs.coachStyle === 'direct' || levels.get(subject.position) === 2;
  const confirmIdea = (plan,choice) => {
    const m = choice || plan.moves[0];
    const idea = !m.pass && core.evaluateMoveCandidate(engine,m.r,m.c);
    const has = tag => idea?.tags.includes(tag);
    if (choice && has('self_atari')) return ['落下后，这块棋还剩几口气？','想象对方马上堵住最后一口气。你能提子或接应吗？'];
    if (has('save_atari')) return ['自己的哪块棋快被提了？','先找只剩一口气的棋。比较向外逃和提掉旁边的对手，数一数哪种走完气更多。'];
    if (idea?.capturesCount) return ['对方有没有快被围住的棋？','找一块只有一口气的对方棋子。提掉它以后，再看看自己能不能安全留下。'];
    if (has('atari')) return ['能让对方不得不回应吗？','找只剩两口气的对方棋子。先堵一边，再想它会往哪儿逃。'];
    if (has('connect')) return ['哪两块棋可以互相照应？','找两块棋之间的空点。对方先走这里，能把你分开吗？'];
    if (plan.stage === '布局') return ['哪里能用较少的棋子围住更多地？','角上有两条边帮你围地。看看还有哪个角是空的，再比较附近的第三线和第四线。'];
    if (plan.stage === '收官') return ['双方的地盘交界处，还有哪里能争？','比较你先走和对方先走的差别。别急着填自己已经围好的地。'];
    if (plan.advice.key === 'fight') return ['哪里还有反击的机会？','先保证自己的棋有退路，再找对方没连好的两块棋，看看能不能分开攻击。'];
    return ['这手该补自己的棋，还是抢地？','先找只有一两口气的棋。双方都安全时，再向空旷的一边展开。'];
  };

  function showChallenge() {
    const {position,choice,plan} = subject;
    const guided = prefs.coachStyle === 'guided';
    const [question,clue] = confirmIdea(plan,choice);
    const more = guided && levels.get(position) !== 1;
    const prev = position.previous;
    const feedback = prev?.teach && core.buildTeachingExplanation(prev.teach,prev.move.color,engine.size,'beginner');
    const title = choice ? '试下 ' + point(choice) : guided ? question : '先想好对手会怎么应';
    const message = guided ? (more ? (choice ? question : '先点棋盘试一手，确认后才会落子。') : clue) :
      choice ? '想好下一步了吗？确认落子后，再看实战讲解。' : '自己选点。对方应手后，再看这一步的得失。';
    $('tutorBody').innerHTML = '<h3>' + title + '</h3><p>' + message + '</p>' +
      '<div class="tutor-actions">' + (more ? '<button id="askClue" class="primary">给点线索</button>' : '') +
      '<button id="askAnswer">' + (choice ? '分析这手' : '看推荐走法') + '</button></div>' +
      (feedback && !choice ? '<p class="tutor-tip"><b>上一手 · ' + point(prev.move) + '</b>' + feedback.text + '</p>' : '');
  }

  function responses(option) {
    if (!option?.replies?.length) return '';
    return '<div class="reply-list"><b>对手可能这样应' +
      (option.assessment ? ' · ' + option.assessment.label : '') + '</b>' +
      option.replies.map(item=>'<p><strong>' + color(item.move) + ' ' + point(item.move) + '</strong> ' + item.note + '</p>').join('') +
      (option.assessment?.detail ? '<p class="meta">' + option.assessment.detail + '</p>' : '') + '</div>';
  }

  function displayPlan() {
    const {plan,choice,alternative,position} = subject;
    const first = plan.moves[0];
    $('tutorStage').textContent = color(first) + '棋 · ' + plan.stage;
    if (!isDirect()) return showChallenge();
    const {label,edge,tip} = plan.advice;
    const lead = edge === null ? '' : Math.abs(edge)<1 ? '形势接近' :
      (edge>0 ? '约领先 ' : '约落后 ') + Math.abs(edge) + ' 目';
    const expected = position.expected;
    const actual = position.move;
    const change = !choice && expected && actual && !same(expected,actual) ?
      '刚才预计' + color(actual) + '棋' + (expected.pass ? '停手' : '走 ' + point(expected)) +
      '，实战' + (actual.pass ? '停手了' : '走了 ' + point(actual)) + '。' : '';
    const line = plan.moves.map((move,i) =>
      '<button data-ply="' + (i+1) + '" aria-label="预演第 ' + (i+1) + ' 手，' + color(move) + point(move) +
      '"><span class="stone ' + (move.color === BLACK ? 'black' : 'white') + '"></span>' + point(move) + '</button>'
    ).join('');
    const compare = alternative && !alternative.pass ?
      '<button id="tutorCompare">' + goIcon('branch') + '改看 ' + point(alternative) + '</button>' : '';
    const pick = choice ? compare : first.pass ?
      '<button id="considerPass">停手前先看形势</button>' :
      '<button class="primary" id="tutorSelect">' + goIcon('target') + '选 ' + point(first) + '</button>';
    const compareMoves = plan.options.length > 1 ? '<button id="compareRoutes">' + goIcon('branch') + '比走法</button>' : '';
    const heading = choice ? '试下 ' + point(choice) : plan.title;
    const aim = plan.options[0]?.assessment?.risk === 2 ? '有丢子风险' : label;
    $('tutorBody').innerHTML =
      '<div class="tutor-goal"><h3>' + heading + '</h3><span class="meta">' + (lead || aim) + '</span></div>' +
      '<p class="tutor-why">' + plan.why + '</p>' +
      '<div class="tutor-actions">' + pick + compareMoves + '<button id="simulateAll" class="' +
      (choice || first.pass ? 'primary' : '') + '">' + goIcon('route') + '推演全局</button></div>' +
      (change ? '<p class="change-note">' + change + '</p>' : '') +
      '<details class="reading"><summary>看后续走法和理由</summary>' +
      '<p>' + plan.summary + '</p>' +
      '<div class="tutor-line" aria-label="点坐标查看每一步">' + line + '</div>' +
      (prefs.planMarks && !first.pass ? '<p class="meta">数字是试下顺序。红圈的棋只剩一口气，金圈的棋还有两口气。</p>' : '') +
      '<p class="tutor-next">' + plan.next + '</p>' + responses(plan.options[0]) +
      '<p class="tutor-tip"><b>' + (plan.options[0]?.assessment?.risk === 2 ? '留意丢子' : label) + '</b>' + tip + '</p></details>';
    $('tutorBody').querySelector('details').ontoggle = drawBoard;
  }

  function redraw() {
    if (!subject?.plan || route) return;
    displayPlan();
    drawBoard();
    reveal($('tutorBody').querySelector('.tutor-actions'));
  }

  async function loadPlan(job) {
    const saved = plans.get(job.position);
    let plan = saved;
    if (!saved || (job.choice && !same(saved.moves[0],job.choice))) {
      job.waiting = true;
      $('tutorStage').textContent = '分析中';
      $('tutorBody').innerHTML = '<p class="meta">正在查看全盘，比较先救棋还是先抢地…</p>';
      plan = await service.plan(engine,job.choice);
      if (subject !== job) return;
      job.waiting = false;
      if (!plan?.moves?.length) {
        $('tutorStage').textContent = '暂停';
        $('tutorBody').innerHTML = '<p>暂时没算出路线，可以继续下棋。</p><button id="retryPlan" class="text-btn">重新分析</button>';
        return;
      }
      if (!job.choice) plans.set(job.position,plan);
    }
    job.plan = plan;
    redraw();
  }

  function sync(enabled,position,choice) {
    $('tutorPanel').hidden = !enabled;
    if (!enabled) {
      if (subject) discard();
      return;
    }
    if (position !== subject?.position || !same(subject?.choice,choice)) {
      const previous = subject?.position === position ? subject.choice : null;
      const best = plans.get(position)?.moves[0];
      const alternative = same(best,choice) ? previous : best;
      discard();
      subject = {position,choice:choice ? {r:choice.r,c:choice.c} : null,alternative};
      loadPlan(subject);
    }
    $('coachStyle').hidden = $('tutorBody').hidden = $('quitTutor').hidden = !!route;
    $('routeBody').hidden = !route;
    if (route) displayFrame();
  }

  // Checkpoints cap the work for random seeks without storing a full
  // 19×19 board for every single simulated move.
  function frameAt(step) {
    let start = step - step % 16;
    while (!route.frames.has(start)) start -= 16;
    const board = route.frames.get(start).clone();
    for (let i = start; i < step; i++) {
      const m = route.moves[i];
      if (m.pass) board.pass();
      else board.play(m.r,m.c);
      if ((i+1) % 16 === 0) route.frames.set(i+1,board.clone());
    }
    return board;
  }

  function goTo(step) {
    if (!route) return;
    route.step = Math.max(0,Math.min(step,route.moves.length));
    route.board = frameAt(route.step);
    route.goal = route.board.over ? null : route.step <= 1 ? subject.plan.advice : strategy(route.board,engine.turn);
    // Keep a short trail on the board even after a jump to a later stage.
    route.numbers = {};
    for (let i = Math.max(0,route.step-6); i < route.step; i++) {
      const m = route.moves[i];
      if (!m.pass) route.numbers[m.r + ',' + m.c] = i+1;
    }
    if (route.step === route.moves.length && !route.computing) pause();
    refresh();
  }

  function play() {
    if (!route || document.hidden) return;
    if (route.step === route.moves.length && !route.computing) goTo(0);
    $('autoRoute').innerHTML = goIcon('pause');
    $('autoRoute').setAttribute('aria-label','暂停播放');
    function tick() {
      if (!route) return;
      // Don't play down one branch and suddenly rewind to a better one.
      if (route.follow && !route.batch.done) {
        timer = setTimeout(tick,200);
        return;
      }
      if (route.step < route.moves.length) goTo(route.step+1);
      if (route.step >= route.moves.length && !route.computing) return pause();
      timer = setTimeout(tick,1200/speed);
    }
    timer = setTimeout(tick,1200/speed);
  }

  const outcome = edge => edge == null ? '未到终局' :
    (edge > 0 ? '领先 ' : '落后 ') + Math.abs(edge) + ' 目';

  function describeLines() {
    const {batch,index,line,goal,repair,step} = route;
    const {lines,result,done} = batch;
    const chosen = result?.recommended;
    const active = lines[index];
    const completed = lines.filter(item=>item.summary).length;
    const player = engine.turn === BLACK ? '黑' : '白';
    $('routeSide').textContent = '你执' + player + ' · ' + (goal?.label || '终局估算');
    $('routeStatus').textContent = !done && batch.probe ? '再试 ' + point(batch.probe) + ' · 第 ' + batch.total + ' 手' :
      !done ? '正在比较 ' + completed + ' / ' + lines.length :
      result ? '单次推演估分 · 含贴目' : '比较中断';
    const buttons = $('routeChoices').children;
    lines.forEach((item,i) => {
      const button = buttons[i];
      const fixed = repair && i === index;
      const shown = fixed ? repair : item;
      const tag = fixed ? '改走' : item.role === 'custom' ? '自选' : item.role === 'risk' ? '易错' :
        i === chosen ? '推荐' :
        item.role === 'main' && !done ? '推荐' : '对照';
      button.dataset.role = fixed ? 'repair' : item.role;
      button.setAttribute('aria-pressed',i === index);
      button.disabled = !item.moves.length;
      button.firstChild.textContent = tag + ' ' + point(fixed ? repair.move : item.move);
      button.lastChild.textContent = shown.summary ? outcome(shown.edge) :
        (fixed ? !route.repairing : done) ? '中断' :
        shown.moves.length ? '第 ' + shown.moves.length + ' 手' : '待推演';
    });
    const swing = active.summary?.turning;
    let reason = active.note;
    if (repair) {
      reason = '第 ' + repair.step + ' 手改走 ' + point(repair.move) + '。' +
        (line.summary ? '原路线' + outcome(active.edge) + '，改走后' + outcome(line.edge) + '。' :
          route.repairing ? '正在重新推演…' : '推演中断，可返回原走法。');
    } else if (step === swing?.step) {
      reason = swing.fix ? '关键转折 · ' + swing.title + '。把这手换成 ' + point(swing.fix) + '，看看局面会怎样变化。' :
        swing.detail;
    } else if (step > 1 && goal) {
      reason = goal.tip;
    } else if (active.role === 'risk' || (active.role === 'custom' && !active.competitive)) {
      if (active.edge > 0) reason += '后面虽能领先，仍要留意这手的风险。';
    } else if (result && chosen >= 0 && !result.winning && lines[chosen].edge < 0) {
      reason = '暂未找到领先的稳妥路线。' + lines[chosen].note;
    } else if (result && chosen !== index && result.winning && active.edge < 0) {
      reason = '试试 ' + point(lines[chosen].move) + '，这次推演中你能领先。' + lines[chosen].note;
    } else if (chosen === index && result?.winning && subject.plan.advice.key === 'fight') {
      const [,reply,next] = active.moves;
      reason = '有机会反超。' + (next && !reply.pass && !next.pass ?
        '若对方走 ' + point(reply) + '，你可以走 ' + point(next) + '，' + next.note : reason);
    } else if (result?.update && index === chosen) {
      reason = '比较后改选 ' + point(active.move) + '。' + reason;
    } else if (result?.winning && index === chosen && lines.some(item=>item.edge>active.edge)) {
      reason = reason + '推荐时也考虑了对手的其他应法。';
    }
    $('routeReason').textContent = reason;
    const replies = $('routeReplies');
    if (replies.dataset.line !== String(index) || !replies.hasChildNodes()) {
      replies.dataset.line = index;
      replies.innerHTML = responses(active);
    }
    replies.hidden = !!repair || step > 1;
    const first = line.moves[0];
    $('applyRoute').hidden = !!first.pass;
    $('applyRoute').textContent = (step > 1 ? '选首手 ' : '选中 ') + point(first);

    $('routeSwing').hidden = !swing;
    $('noSwing').hidden = !!swing;
    $('noSwing').textContent = active.summary || done ? '这条路线暂时没有明显的转折。' : '还在推演，算完后会检查有没有关键转折。';
    if (!swing) return;
    $('routeSwing').dataset.kind = repair ? 'repair' : swing.kind;
    $('swingTitle').textContent = repair ? '换一手试试' : '关键转折 · ' + swing.title;
    const jump = !repair && step === swing.step ? swing.effectStep : swing.step;
    $('swingJump').textContent = '看第 ' + jump + ' 手';
    $('swingJump').dataset.step = jump;
    $('swingDetail').textContent = repair ? '原先' + swing.detail : swing.detail;
    $('swingTip').textContent = repair ? (repair.edge != null && repair.edge < active.edge ?
      '这手能改善局部，后面的应对仍然重要。这次推演的终局估分反而更低。' : '') : swing.fixText;
    $('swingTry').hidden = !swing.fix;
    $('swingTry').disabled = !done;
    $('swingTry').textContent = repair ? '返回原走法' : swing.fix ?
      '第 ' + swing.step + ' 手改走 ' + point(swing.fix) + '，看后续' : '';
  }

  function displayFrame() {
    describeLines();
    const {step,board,moves,map,computing,summary} = route;
    const move = moves[step-1];
    const stage = board.over ? '终局' : move?.stage || subject.plan.stage;
    $('tutorStage').textContent = '推演 · ' + stage;
    $('routeSlider').max = moves.length;
    $('routeSlider').value = step;
    $('routeCount').textContent = step + ' / ' + moves.length;
    $('routePrev').disabled = step === 0;
    $('routeNext').disabled = step === moves.length;
    $('routeMap').setAttribute('aria-pressed',map);
    $('routeTitle').textContent = move ? '推演第 ' + step + ' 手 · ' + color(move) + ' ' + point(move) : '起点 · 当前局面';
    $('routeNote').textContent = move ? move.note : subject.plan.summary;

    const jumps = new Map([['起点',0]]);
    moves.forEach((m,i) => { if (!jumps.has(m.stage)) jumps.set(m.stage,i+1); });
    if (!computing) jumps.set(summary?.over ? '终局' : '末手',moves.length);
    $('jumpEnd').textContent = summary?.over ? '看终局' : '看末手';
    $('jumpEnd').disabled = computing;
    const roles = [...jumps.keys()].join();
    const row = $('routeJumps');
    if (row.dataset.roles !== roles) {
      row.dataset.roles = roles;
      row.innerHTML = [...jumps.keys()].map(name => '<button>' + name + '</button>').join('');
    }
    const current = !step ? '起点' : step === moves.length && !computing && !summary?.over ? '末手' : stage;
    for (const button of row.children) {
      button.dataset.jump = jumps.get(button.textContent);
      button.setAttribute('aria-pressed',button.textContent === current);
    }

    let msg = map ? '黑白方块标出双方可能围住的地。空白处还没定下来。' :
      (prefs.planMarks ? '数字标出最近六手。' : '') + '每条线只演示一种应法，估分未扣死子。';
    if (computing) msg = '正在向后推演，已算到第 ' + moves.length + ' 手。';
    else if (!summary) msg = '推演中断，可以回到原局再试。';
    else if (!summary.over) msg = (summary.reason === 'cycle' ? '出现重复局面' : '达到推演手数上限') + '，未推至终局。';
    else if (board.over) {
      const {diff,komi} = summary.score;
      msg = '按盘面估算，' + (diff > 0 ? '黑' : '白') + '棋领先 ' + Math.abs(diff) + ' 目。白棋已加 ' + komi + ' 目，未判死子。';
    }
    $('routeProgress').textContent = msg;
  }

  // A repair reuses the prefix up to the decision. All other positions
  // are replayed from this line's own checkpoints, never the real board.
  function openLine(index,step,repair=null) {
    pause();
    if (route.repairing) service.stop();
    route.repairing = false;
    route.index = index;
    route.repair = repair;
    route.line = repair || route.batch.lines[index];
    route.frames = new Map([[0,engine.clone()]]);
    goTo(step);
  }

  function revealBoard() {
    const top = $('mainCanvas').getBoundingClientRect().top;
    if (top < 0) window.scrollBy(0,Math.floor(top-7));
    const tab = $('routeBody').dataset.tab;
    reveal($(tab === 'compare' ? 'routeChoices' : tab === 'swing' ? 'swingTitle' : 'routeNote'));
  }

  function append(line,part) {
    // A worker that fails mid-job restarts from the beginning locally.
    if (part.total > line.moves.length) {
      line.moves.push(...part.moves.slice(line.moves.length - (part.total-part.moves.length)));
    }
    if (part.summary) {
      line.summary = part.summary;
      line.edge = part.edge;
    }
  }

  function schedulePaint(run) {
    if (run.paint) return;
    run.paint = requestAnimationFrame(() => {
      run.paint = 0;
      if (route === run) displayFrame();
    });
  }

  async function startRoute(step,auto,compare=false) {
    const job = subject;
    if (!job?.plan || route) return;
    const batch = job.saved || {done:false,lines:job.plan.options.map((option,i)=>({
      ...option,moves:i===0 ? job.plan.moves.slice() : []
    }))};
    const run = route = {
      batch,map:false,
      get moves() { return this.line.moves; },
      get summary() { return this.line.summary; },
      get computing() { return this.repairing || (!batch.done && (this.follow || !this.summary)); }
    };
    $('routeReplies').replaceChildren();
    selectTab(compare ? 'compare' : 'play');
    $('routeChoices').innerHTML = batch.lines.map(() =>
      '<button><b></b><span></span></button>').join('');
    const prefer = !job.choice && (auto || compare);
    const first = prefer && batch.result ? batch.result.recommended : 0;
    openLine(first,step);
    run.follow = prefer;
    if (auto) play();
    revealBoard();
    if (batch.done) return;
    const result = await service.compare(engine,job.plan,part => {
      if (route !== run) return;
      if (part.probe) {
        batch.probe = part.probe;
        batch.total = part.total;
      } else append(batch.lines[part.index],part);
      schedulePaint(run);
    });
    if (route !== run) return;
    if (result?.extra) {
      batch.lines.push(result.extra);
      $('routeChoices').insertAdjacentHTML('beforeend','<button><b></b><span></span></button>');
    }
    batch.done = true;
    batch.result = result;
    if (result) job.saved = batch;
    // Keep an explicitly selected point or a manually scrubbed frame.
    if (result && run.follow && result.recommended !== run.index) {
      const playing = !!timer;
      openLine(result.recommended,1);
      if (playing) play();
    } else displayFrame();
  }

  async function tryRepair() {
    const run = route;
    const original = run.batch.lines[run.index];
    const swing = original.summary?.turning;
    if (!swing?.fix || !run.batch.done) return;
    if (run.repair) {
      openLine(run.index,swing.step);
      return revealBoard();
    }
    const moves = original.moves.slice(0,swing.step-1);
    moves.push({...swing.fix,stage:original.moves[swing.step-1].stage,note:swing.fixText});
    const repair = {moves,step:swing.step,move:swing.fix};
    openLine(run.index,swing.step,repair);
    run.repairing = true;
    displayFrame();
    revealBoard();
    const summary = await service.simulate(engine,moves.slice(),part => {
      if (route !== run || run.repair !== repair) return;
      append(repair,part);
      schedulePaint(run);
    });
    if (route !== run || run.repair !== repair) return;
    run.repairing = false;
    repair.summary = summary;
    repair.edge = summary?.over ? summary.score.diff * (engine.turn === BLACK ? 1 : -1) : null;
    displayFrame();
  }

  function leave() {
    if (!route) return;
    pause();
    if (route.repairing || !route.batch.done) service.stop();
    const saved = subject.saved;
    if (!subject.choice && saved?.result.update) {
      // Keep the new lesson and its comparison in the same order.
      subject.plan = saved.result.update;
      plans.set(subject.position,subject.plan);
      saved.lines.unshift(...saved.lines.splice(saved.result.recommended,1));
      saved.lines.forEach((line,i) => line.role = subject.plan.options[i].role);
      saved.result = {recommended:0,winning:true};
      displayPlan();
    }
    route = null;
    $('tutorStage').textContent = color(subject.plan.moves[0]) + '棋 · ' + subject.plan.stage;
    refresh();
    const top = $('mainCanvas').getBoundingClientRect().top;
    if (top < 0) window.scrollBy(0,Math.floor(top-7));
    reveal($('tutorBody').querySelector('.tutor-actions'));
  }
  function selectTab(name) {
    $('routeBody').dataset.tab = name;
    for (const button of $('routeTabs').children) button.setAttribute('aria-pressed',button.dataset.tab === name);
  }
  $('routeTabs').onclick = e => {
    if (!e.target.dataset.tab) return;
    selectTab(e.target.dataset.tab);
    revealBoard();
  };
  $('jumpEnd').onclick = () => { pause(); goTo(route.moves.length); revealBoard(); };
  $('coachStyle').value = prefs.coachStyle;
  $('coachStyle').onchange = e => {
    prefs.coachStyle = e.target.value;
    if (subject) levels.delete(subject.position);
    save();
    redraw();
  };
  $('tutorBody').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'askClue' || button.id === 'askAnswer') {
      levels.set(subject.position,button.id === 'askClue' ? 1 : 2);
      return redraw();
    }
    if (button.dataset.ply) startRoute(Number(button.dataset.ply),false);
    if (button.id === 'simulateAll') startRoute(1,true);
    if (button.id === 'compareRoutes') startRoute(1,false,true);
    if (button.id === 'tutorSelect') {
      const {r,c} = subject.plan.moves[0];
      select(r,c);
    }
    if (button.id === 'tutorCompare') select(subject.alternative.r,subject.alternative.c);
    if (button.id === 'considerPass') $('btnTerritory').click();
    if (button.id === 'retryPlan') loadPlan(subject);
  };
  $('routeChoices').onclick = event => {
    const button = event.target.closest('button');
    if (!button || !route) return;
    const index = Array.from($('routeChoices').children).indexOf(button);
    const item = route.batch.lines[index];
    const atEnd = route.board.over;
    if (item?.moves.length) {
      openLine(index,atEnd && item.summary?.over ? item.moves.length : 1);
      revealBoard();
    }
  };
  $('applyRoute').onclick = () => {
    const move = route.moves[0];
    leave();
    if (!move.pass) select(move.r,move.c);
  };
  $('swingJump').onclick = () => {
    pause();
    goTo(Number($('swingJump').dataset.step));
    revealBoard();
  };
  $('swingTry').onclick = tryRepair;
  $('routeJumps').onclick = event => {
    const step = event.target.dataset.jump;
    if (step !== undefined) { pause(); goTo(Number(step)); revealBoard(); }
  };
  $('routeSlider').oninput = e => { pause(); goTo(e.target.valueAsNumber); };
  $('routePrev').onclick = () => { pause(); goTo(route.step-1); };
  $('routeNext').onclick = () => { pause(); goTo(route.step+1); };
  $('routeMap').onclick = () => { route.map = !route.map; refresh(); };
  $('autoRoute').onclick = () => timer ? pause() : play();
  $('routeSpeed').onclick = () => {
    speed = speed === 4 ? 1 : speed*2;
    $('routeSpeed').textContent = speed + ' 倍速';
    if (timer) { pause(); play(); }
  };
  $('leaveRoute').onclick = leave;
  $('quitTutor').onclick = exit;
  return {
    sync, discard, leave, pause, redraw,
    expectedReply(move) {
      const line = subject?.plan?.moves;
      return line && isDirect() && same(line[0],move) ? line[1] : undefined;
    },
    get view() { return route; },
    get path() {
      if (!subject?.plan || !isDirect()) return null;
      const count = $('tutorBody').querySelector('details')?.open ? 4 : 1;
      return {moves:subject.plan.moves.slice(0,count),preview:!!subject.choice};
    }
  };
}
