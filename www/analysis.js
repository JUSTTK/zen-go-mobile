// A Blob keeps the worker available even when the game opens via file://.
// Ordinary opponents don't need the tutor code. The tutor has its own job
// queue, so cancelling a simulation cannot discard a real move.
function createAnalysis(core, makeTutor = null, makeReview = null) {
  function* solve(api, tutor, {position, task, level, style, preferred, prefix, plan}) {
    const game = Object.assign(new api.GoEngine(position.size),position);
    if (task === 'plan') return tutor.plan(game,preferred);
    if (task === 'simulate') return yield* tutor.simulate(game,prefix);
    if (task === 'compare') return yield* tutor.compare(game,plan);
    if (task === 'hints') return api.analyzePosition(game,5,3);
    return api.chooseAIMove(game,level,style);
  }
  let worker, pending, disabled = !window.Worker;
  function finish(value) {
    if (!pending) return;
    const job = pending;
    pending = null;
    clearTimeout(job.timer);
    job.resolve(value);
  }
  function stop() {
    worker?.terminate();
    worker = null;
    finish(null);
  }
  function local() {
    disabled = true;
    worker?.terminate();
    worker = null;
    if (!pending) return;
    const job = pending;
    clearTimeout(job.timer);
    const iterator = solve(core,makeTutor?.(core,makeReview?.(core)),job.request);
    // Yield between batches on WebViews without worker support.
    function tick() {
      if (job !== pending) return;
      try {
        const result = iterator.next();
        if (result.done) return finish(result.value);
        job.progress?.(result.value);
        if (job === pending) job.timer = setTimeout(tick,0);
      } catch (error) {
        console.error(error);
        finish(null);
      }
    }
    job.timer = setTimeout(tick,0);
  }
  function startWorker() {
    const script = 'const api = (' + createGoCore + ')();\n' +
      'const review = ' + (makeReview ? '(' + makeReview + ')(api)' : 'null') + ';\n' +
      'const tutor = ' + (makeTutor ? '(' + makeTutor + ')(api,review)' : 'null') + ';\n' +
      'const solve = ' + solve + ';\n' +
      'onmessage = e => { const iterator = solve(api,tutor,e.data);' +
      ' for (;;) { const result = iterator.next();' +
      ' if (result.done) { postMessage(result.value); break; }' +
      ' postMessage({chunk:result.value}); } };';
    const url = URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
    try { worker = new Worker(url); }
    finally { URL.revokeObjectURL(url); }
    const current = worker;
    current.onmessage = e => {
      if (current !== worker || !pending) return;
      if (!e.data?.chunk) return finish(e.data);
      clearTimeout(pending.timer);
      pending.timer = setTimeout(local,6000);
      pending.progress?.(e.data.chunk);
    };
    current.onerror = e => {
      e.preventDefault();
      if (current === worker) local();
    };
  }
  function submit(game,options,progress) {
    if (pending) stop();
    const request = {position:game.clone(), ...options};
    return new Promise(resolve => {
      pending = {resolve,request,progress};
      if (disabled) return local();
      try {
        if (!worker) startWorker();
        pending.timer = setTimeout(local,6000);
        worker.postMessage(request);
      } catch { local(); }
    });
  }
  return {
    stop,
    run: (game,level,hints = false,style = 'balanced') => submit(game,{task:hints ? 'hints' : 'move', level,style}),
    plan: (game,preferred) => submit(game,{task:'plan',preferred}),
    compare: (game,plan,progress) => submit(game,{task:'compare',plan},progress),
    simulate: (game,prefix,progress) => submit(game,{task:'simulate',prefix},progress)
  };
}
