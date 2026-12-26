// Send an independent position to a single reusable worker. Bundling the same
// rule factory in its Blob also works when index.html is opened via file://.
function createAnalysis(core) {
  function solve(api, {position, level, hints}) {
    const game = Object.assign(new api.GoEngine(position.size), position);
    return hints ? api.analyzePosition(game, 5, 3) : api.chooseAIMove(game, level);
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
    if (pending) {
      clearTimeout(pending.timer);
      pending.timer = setTimeout(() => {
        const request = pending.request;
        finish(solve(core, request));
      }, 0);
    }
  }
  function run(game, level, hints = false) {
    if (pending) stop();
    const request = {position:game.clone(), level, hints};
    return new Promise(resolve => {
      pending = {resolve, request};
      if (disabled) return local();
      try {
        if (!worker) {
          const script = 'const api = (' + createGoCore + ')();\n' +
            'onmessage = e => postMessage((' + solve + ')(api, e.data));';
          const url = URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
          try { worker = new Worker(url); }
          finally { URL.revokeObjectURL(url); }
          const current = worker;
          current.onmessage = e => { if (current === worker) finish(e.data); };
          current.onerror = e => {
            e.preventDefault();
            if (current === worker) local();
          };
        }
        pending.timer = setTimeout(local, 6000);
        worker.postMessage(request);
      } catch { local(); }
    });
  }
  return {run, stop};
}
