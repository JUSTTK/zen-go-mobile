// Teaching has its own disposable board and worker. Only the explicit
// “选中” action hands a point back to the real game's confirmation flow.
function createTeaching({$, core, engine, drawBoard, refresh, select, exit, reveal}) {
  const {coordStr,BLACK} = core;
  const service = createAnalysis(core,createGoTutor);
  const plans = new WeakMap();
  const point = m => m.pass ? '停手' : coordStr(m.r,m.c,engine.size);
  const color = m => m.color === BLACK ? '黑' : '白';
  const same = (a,b) => a?.r === b?.r && a?.c === b?.c && !!a?.pass === !!b?.pass;
  let subject = null, route = null, timer = null, speed = 1;

  function pause() {
    clearTimeout(timer);
    timer = null;
    $('autoRoute').innerHTML = goIcon('play');
    $('autoRoute').setAttribute('aria-label', '自动播放');
  }
  function discard() {
    pause();
    if (subject?.waiting || route?.computing) service.stop();
    route = subject = null;
  }

  function displayPlan() {
    const {plan,choice,alternative,position} = subject;
    const first = plan.moves[0];
    $('tutorStage').textContent = color(first) + '棋 · ' + plan.stage;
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
      '<button id="tutorSelect">' + goIcon('target') + '选中 ' + point(first) + '</button>';
    $('tutorBody').innerHTML =
      '<h3>' + (choice ? '试下 ' + point(choice) + ' · ' : '') + plan.title + '</h3>' +
      '<p>' + change + plan.summary + '</p><p class="tutor-why">' + plan.why + '</p>' +
      '<div class="tutor-line" aria-label="点坐标查看每一步">' + line + '</div>' +
      '<p class="tutor-next">' + plan.next + '</p>' +
      '<div class="tutor-actions">' + pick + '<button id="simulateAll" class="primary">' +
      goIcon('route') + '推演全局</button></div>';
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
    displayPlan();
    drawBoard();
    reveal($('tutorBody').querySelector('.tutor-actions'));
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
    $('tutorBody').hidden = $('quitTutor').hidden = !!route;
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
      if (route.step < route.moves.length) goTo(route.step+1);
      if (route.step >= route.moves.length && !route.computing) return pause();
      timer = setTimeout(tick,1200/speed);
    }
    timer = setTimeout(tick,1200/speed);
  }

  function displayFrame() {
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
    $('routeTitle').textContent = move ? '第 ' + step + ' 手 · ' + color(move) + ' ' + point(move) : '起点 · 当前局面';
    $('routeNote').textContent = move ? move.note : subject.plan.summary;

    const jumps = new Map([['起点',0]]);
    moves.forEach((m,i) => { if (!jumps.has(m.stage)) jumps.set(m.stage,i+1); });
    if (!computing) jumps.set(summary?.over ? '终局' : '末手',moves.length);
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

    let msg = map ? '黑白方块表示双方可能围住的地。空白处还没定下来。' :
      '数字标出最近六手。这是一种可能的走法，原局未改变。';
    if (computing) msg = '正在向后推演，已算到第 ' + moves.length + ' 手。';
    else if (!summary) msg = '推演中断，可以回到原局再试。';
    else if (!summary.over) msg = (summary.reason === 'cycle' ? '出现重复局面' : '达到推演手数上限') + '，未推至终局。';
    else if (board.over) {
      const {diff,komi} = summary.score;
      msg = '按盘面估算，' + (diff > 0 ? '黑' : '白') + '棋领先 ' + Math.abs(diff) + ' 目。白贴 ' + komi + ' 目，未判死子。';
    }
    $('routeProgress').textContent = msg;
  }

  async function startRoute(step,auto) {
    const job = subject;
    if (!job?.plan || route) return;
    const line = job.plan.moves;
    const run = route = {step:0,moves:line.slice(),frames:new Map([[0,engine.clone()]]),
      map:false,computing:true};
    goTo(step);
    if (auto) play();
    reveal($('routeBody'));
    const summary = await service.simulate(engine,line,part => {
      if (route !== run || part.total <= run.moves.length) return;
      // If the worker restarts locally, ignore batches already shown.
      run.moves.push(...part.moves.slice(run.moves.length - (part.total-part.moves.length)));
      if (!run.paint) run.paint = requestAnimationFrame(() => {
        run.paint = 0;
        if (route === run) displayFrame();
      });
    });
    if (route !== run) return;
    run.computing = false;
    run.summary = summary;
    displayFrame();
  }

  function leave() {
    if (!route) return;
    pause();
    if (route.computing) service.stop();
    route = null;
    $('tutorStage').textContent = color(subject.plan.moves[0]) + '棋 · ' + subject.plan.stage;
    refresh();
    reveal($('tutorBody').querySelector('.tutor-actions'));
  }
  $('tutorBody').onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.ply) startRoute(Number(button.dataset.ply),false);
    if (button.id === 'simulateAll') startRoute(1,true);
    if (button.id === 'tutorSelect') {
      const {r,c} = subject.plan.moves[0];
      select(r,c);
    }
    if (button.id === 'tutorCompare') select(subject.alternative.r,subject.alternative.c);
    if (button.id === 'considerPass') $('btnTerritory').click();
    if (button.id === 'retryPlan') loadPlan(subject);
  };
  $('routeJumps').onclick = event => {
    const step = event.target.dataset.jump;
    if (step !== undefined) { pause(); goTo(Number(step)); }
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
    sync, discard, leave, pause,
    expectedReply(move) {
      const line = subject?.plan?.moves;
      return line && same(line[0],move) ? line[1] : undefined;
    },
    get view() { return route; },
    get marker() {
      const first = subject?.plan?.moves[0];
      return first && !subject.choice && !first.pass ? first : null;
    }
  };
}
