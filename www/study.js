function studyDay(date) {
  return date.getFullYear()*10000 + (date.getMonth()+1)*100 + date.getDate();
}

// Count only assessed attempts. Replaying a demonstration or exploring a
// variation that cannot be evaluated does not lower the learner's results.
function trackStudy(progress,kind,id,correct,date=new Date()) {
  const data = progress.study ||= {puzzles:{},lessons:{},calendar:{}};
  const entry = data[kind][id] ||= {wins:0,misses:0,streak:0};
  entry[correct ? 'wins' : 'misses']++;
  entry.streak = correct ? entry.streak+1 : 0;
  entry.last = studyDay(date);
  data.calendar[entry.last] = (data.calendar[entry.last] || 0)+1;
  const due = new Date(date);
  due.setDate(due.getDate() + [0,1,3,7,14][Math.min(4,entry.streak)]);
  entry.due = studyDay(due);
}

function studyReview(items,records,day) {
  const priority = item => {
    const stats = records?.[item.id];
    if (!stats || stats.due > day) return -1;
    return (stats.streak ? 0 : 5) + stats.misses/(stats.wins+1) + 1/(stats.streak+1);
  };
  return items.filter(item=>priority(item)>=0).sort((a,b)=>priority(b)-priority(a) ||
    records[a.id].due-records[b.id].due);
}

// A day's selection stays stable across reloads, even as the learner improves.
function dailyPractice(puzzles, progress, date = new Date()) {
  const day = studyDay(date);
  const current = progress.daily;
  if (current?.day === day && Array.isArray(current.done) && current.ids?.length === 3 &&
      current.ids.every(id => puzzles.some(p => p.id === id))) return current;
  const solved = new Set(progress.solvedPuzzles);
  const mistakes = new Set(progress.wrongPuzzles);
  const levels = ['启蒙','初级','中级','高级'];
  const level = levels.findIndex(tier => puzzles.some(p => p.tier === tier && !solved.has(p.id)));
  const tier = level < 0 ? 3 : level;
  const ids = [], topics = new Set();
  function pick(pool) {
    const items = pool.filter(p => !ids.includes(p.id));
    if (!items.length) return;
    const diverse = items.filter(p => !topics.has(p.topic));
    const choices = diverse.length ? diverse : items;
    const item = choices[(day + ids.length * 7) % choices.length];
    ids.push(item.id);
    topics.add(item.topic);
  }
  const fresh = puzzles.filter(p => !solved.has(p.id));
  const due = studyReview(puzzles,progress.study?.puzzles,day);
  const wrong = puzzles.filter(p => mistakes.has(p.id));
  const first = due.find(p => mistakes.has(p.id)) || (wrong.length && wrong[day % wrong.length]) || due[0];
  if (first) pick([first]);
  if (!ids.length) pick(fresh.filter(p => levels.indexOf(p.tier) <= tier));
  pick(fresh.filter(p => p.tier === levels[tier]));
  pick(fresh.filter(p => p.tier === levels[Math.min(tier + 1, 3)]));
  while (ids.length < Math.min(3,puzzles.length)) {
    pick(fresh.some(p => !ids.includes(p.id)) ? fresh : puzzles);
  }
  return {day,ids,done:[]};
}

// Both study modes use the same rules and coordinates as a live game.
function setupStudy({ $, GoEngine, GoBoardRenderer, coordStr, progress, save, sound, cue, toast, revealFeedback, puzzleAI }) {
  const puzzles = window.ZEN_PUZZLES;
  const lessons = window.ZEN_LESSONS;
  const add = (list, id) => { if (!list.includes(id)) list.push(id); };
  const remove = (list, id) => { if (list.includes(id)) list.splice(list.indexOf(id), 1); };
  const position = ([r,c]) => coordStr(r, c, 9);
  const pad = n => String(n).padStart(2, '0');
  const mobile = matchMedia('(max-width:820px), (max-width:1100px) and (max-aspect-ratio:7/8)');
  const landscape = matchMedia('(min-width:560px) and (max-height:550px)');
  // On short screens, another row below the board pushes the trial controls
  // off screen. In two-column layouts keep them with the move explanations.
  function placeTrialControls() {
    const panel = $('pzSandbox');
    if (mobile.matches && !landscape.matches) {
      if (panel.previousElementSibling !== $('puzzleActions')) $('puzzleActions').after(panel);
    } else if (panel.nextElementSibling !== $('pzFeedback')) $('pzFeedback').before(panel);
  }
  placeTrialControls();
  let filter = 'all', dailyMode = false, replay = null;
  const daily = () => {
    const selection = dailyPractice(puzzles,progress);
    if (selection !== progress.daily) {
      replay = null;
      progress.daily = selection;
      save();
    }
    return selection;
  };

  // A replay has its own checklist. The original completion stays saved.
  function currentSet() {
    const today = daily();
    return dailyMode && replay ? {...today,done:replay} : today;
  }

  function renderReport() {
    const today = new Date(), day = studyDay(today);
    const {calendar={},puzzles:results={},lessons:quizzes={}} = progress.study || {};
    const week = $('studyWeek');
    week.replaceChildren();
    let days = 0;
    for (let i=6;i>=0;i--) {
      const date = new Date(today);
      date.setDate(date.getDate()-i);
      const attempts = calendar[studyDay(date)] || 0;
      if (attempts) days++;
      const cell = document.createElement('span');
      cell.className = attempts ? 'practiced' : '';
      cell.textContent = i ? '周' + '日一二三四五六'[date.getDay()] : '今天';
      cell.setAttribute('aria-label',cell.textContent + '，作答 ' + attempts + ' 次');
      week.append(cell);
    }
    $('reportSummary').textContent = '近 7 天练习 ' + days + ' 天';
    const due = studyReview(puzzles,results,day);
    const weak = due[0] || puzzles.find(p=>progress.wrongPuzzles.includes(p.id));
    const topics = new Map();
    for (const p of puzzles) {
      const s = results[p.id];
      if (!s) continue;
      const group = topics.get(p.topic) || {wins:0,misses:0};
      group.wins += s.wins;
      group.misses += s.misses;
      topics.set(p.topic,group);
    }
    const focus = [...topics].filter(([,s])=>s.misses).sort((a,b)=>
      b[1].misses/(b[1].wins+1)-a[1].misses/(a[1].wins+1))[0];
    const next = weak || puzzles.find(p=>p.topic === focus?.[0] && !progress.solvedPuzzles.includes(p.id)) ||
      puzzles.find(p=>!progress.solvedPuzzles.includes(p.id)) || puzzles[0];
    const related = studyReview(lessons,quizzes,day)[0] || lessons.find(l=>l.practice === next.id) ||
      lessons.find(l=>puzzles.some(p=>p.id === l.practice && p.topic === next.topic)) ||
      lessons.find(l=>!progress.doneLessons.includes(l.id)) || lessons[0];
    const intro = focus ? '「' + focus[0] + '」有 ' + focus[1].misses + ' 次没达成目标。' : '';
    $('studyAdvice').textContent = intro + (weak ? '今天先复习' : '下一题建议练') +
      '「' + next.title + '」。' + (due.length ? '到期复习 ' + due.length + ' 题。' : '') +
      '自由试下和演示不计成绩。';
    $('reviewWeak').textContent = weak ? '重练这题' : '练下一题';
    $('reviewWeak').onclick = () => {
      resetFilters();
      puzzle.load(puzzles.indexOf(next));
      window.scrollTo(0,0);
    };
    $('reviewLesson').textContent = '第 ' + (lessons.indexOf(related)+1) + ' 课 · ' + related.title;
    $('reviewLesson').onclick = () => openLesson(related.id);
  }

  function renderDaily() {
    renderReport();
    const {ids,done} = currentSet();
    $('dailyStart').classList.toggle('selected',dailyMode);
    const left = ids.filter(id => !done.includes(id));
    $('dailyLabel').textContent = dailyMode ? (replay ? '退出重练' : '退出今日三题') :
      (left.length ? '今日三题 · ' + done.length + ' / 3' : '今日三题已完成 · 再练');
    $('dailyTrack').innerHTML = ids.map(id => '<i class="' +
      (done.includes(id) ? 'done' : dailyMode && puzzle.item?.id === id ? 'here' : '') + '"></i>').join('');
    $('btnPzNext').textContent = dailyMode && !left.length ? '完成' : '下一题';
  }

  function resetFilters(category = 'all') {
    dailyMode = false;
    filter = category;
    $('topic').value = '';
    $('puzzleQuery').value = '';
  }

  function search(input, ...terms) {
    const text = terms.join(' ').toLowerCase();
    return $(input).value.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
  }

  function updateBookmark() {
    const saved = progress.favorites.includes(puzzle.item.id);
    $('bookmark').setAttribute('aria-pressed',saved);
    $('bookmark').title = saved ? '取消收藏' : '收藏本题';
    $('bookmark').setAttribute('aria-label',$('bookmark').title);
  }


  function closeLibrary() {
    document.querySelectorAll('.library.open').forEach(el => {
      el.classList.remove('open');
      document.body.style.overflow = '';
      document.querySelector('[data-library="' + el.id + '"]').focus({preventScroll:true});
    });
  }

  function revealItem(container) {
    const item = container.querySelector('.active');
    if (!item) return;
    const offset = item.getBoundingClientRect().top - container.getBoundingClientRect().top;
    if (offset < 0 || offset + item.offsetHeight > container.clientHeight)
      container.scrollTop += offset - (container.clientHeight - item.offsetHeight) / 2;
  }

  document.querySelectorAll('[data-library]').forEach(button => {
    button.onclick = () => {
      const library = $(button.dataset.library);
      library.classList.add('open');
      document.body.style.overflow = 'hidden';
      library.querySelector('[data-fold]').focus({preventScroll:true});
      revealItem(library.querySelector('.catalog'));
    };
  });
  document.addEventListener('click', e => {
    if (!document.querySelector('.library.open')) return;
    if (!e.target.closest('.library')) {
      e.preventDefault();
      e.stopPropagation();
      closeLibrary();
    } else if (e.target.closest('[data-fold]')) closeLibrary();
  },true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLibrary(); });
  window.addEventListener('resize', () => {
    placeTrialControls();
    if (!mobile.matches) closeLibrary();
  });

  function matches(p) {
    if (dailyMode) return daily().ids.includes(p.id);
    if ($('topic').value && p.topic !== $('topic').value) return false;
    if (!search('puzzleQuery',p.title,p.topic,p.goal,p.tier)) return false;
    if (filter === 'saved') return progress.favorites.includes(p.id);
    if (filter === 'new') return !progress.solvedPuzzles.includes(p.id);
    if (filter === 'wrong') return progress.wrongPuzzles.includes(p.id);
    return filter === 'all' || p.tier === filter;
  }

  function catalogButton(index, item, session, status, cls) {
    const b = document.createElement('button');
    b.innerHTML = '<span class="num">' + pad(index + 1) + '</span>' + item.title +
      '<span class="meta ' + cls + '">' + status + '</span>';
    if (item === session.item) {
      b.className = 'active';
      b.setAttribute('aria-current','true');
    }
    b.onclick = () => {
      session.load(index);
      closeLibrary();
      if (mobile.matches) window.scrollTo(0,0);
    };
    return b;
  }

  function renderPuzzles() {
    updateBookmark();
    renderDaily();
    $('puzzleStats').textContent = '已解 ' + progress.solvedPuzzles.length + ' / ' + puzzles.length;
    $('puzzleFilters').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', !dailyMode && b.dataset.cat === filter);
      b.setAttribute('aria-pressed', !dailyMode && b.dataset.cat === filter);
    });
    const list = $('puzzleList');
    list.replaceChildren();
    const pool = dailyMode ? daily().ids.map(id => puzzles.find(p => p.id === id)) : puzzles;
    pool.forEach(p => {
      const i = puzzles.indexOf(p);
      if (!matches(p)) return;
      const retry = progress.wrongPuzzles.includes(p.id);
      const solved = progress.solvedPuzzles.includes(p.id);
      const viewed = progress.viewedPuzzles.includes(p.id);
      list.append(catalogButton(i, p, puzzle, retry ? '再练' : solved ? '已解 ✓' : viewed ? '看过演示' : p.topic || p.tier,
        retry ? 'retry' : solved ? 'done' : ''));
    });
    if (!list.childElementCount) {
      const msg = filter === 'wrong' && !progress.wrongPuzzles.length ? '还没有错题。答错后会自动收进来。' :
        filter === 'saved' && !progress.favorites.length ? '点棋盘上方的书签，收藏想再练的题。' :
        filter === 'new' && progress.solvedPuzzles.length === puzzles.length ? '题库已全部完成！' : '没有匹配的题目，试试点“全部”。';
      list.innerHTML = '<p>' + msg + '</p>';
    }
    revealItem(list);
  }

  function renderLessons() {
    const list = $('guideSidebar');
    list.replaceChildren();
    let stage = '';
    lessons.forEach((l, i) => {
      if (!search('lessonQuery',l.title,l.stage,l.prose)) return;
      if (l.stage !== stage) {
        stage = l.stage;
        const label = document.createElement('h3');
        label.textContent = stage;
        list.append(label);
      }
      const done = progress.doneLessons.includes(l.id);
      list.append(catalogButton(i, l, lesson, done ? '已掌握' : '', done ? 'done' : ''));
    });
    if (!list.childElementCount) list.innerHTML = '<p>没找到这节课。试试“提子”或“征子”。</p>';
    const count = progress.doneLessons.length;
    $('guideProgressLbl').textContent = '已学 ' + count + ' / ' + lessons.length + ' 课';
    $('guideProgressBar').style.width = (100 * count / lessons.length) + '%';
    $('btnMarkLesson').textContent = progress.doneLessons.includes(lesson.item.id) ? '已掌握 ✓' : '标记掌握';
    revealItem(list);
  }

  function setMastered(yes) {
    (yes ? add : remove)(progress.doneLessons, lesson.item.id);
    save();
    renderLessons();
  }

  function loadQuiz(quiz) {
    $('lessonQuiz').open = false;
    $('quizTitle').textContent = quiz.question;
    $('quizResult').textContent = '';
    const answers = $('quizOptions');
    answers.replaceChildren();
    quiz.options.forEach((option, i) => {
      const button = document.createElement('button');
      button.textContent = 'ABC'[i] + '  ' + option;
      button.onclick = () => {
        if (button.disabled) return;
        const correct = i === quiz.answer;
        trackStudy(progress,'lessons',lesson.item.id,correct);
        save();
        renderReport();
        button.className = correct ? 'active' : 'wrong';
        $('quizResult').className = correct ? '' : 'warn';
        $('quizResult').textContent = correct ? '答对了！' + quiz.explain : '再想一想。' + quiz.explain;
        cue(correct ? 'complete' : 'retry');
        if (correct) {
          setMastered(true);
          for (const b of answers.children) b.disabled = true;
        }
      };
      answers.append(button);
    });
  }

  class Session {
    constructor(isPuzzle) {
      this.isPuzzle = isPuzzle;
      this.items = isPuzzle ? puzzles : lessons;
      this.key = isPuzzle ? 'lastPuzzle' : 'lastLesson';
      this.canvas = $(isPuzzle ? 'tsumegoCanvas' : 'lessonCanvas');
      this.board = new GoEngine(9);
      this.replyCount = new Map();
      this.renderer = new GoBoardRenderer(this.canvas, () => 9);
      this.message = $(isPuzzle ? 'pzFeedback' : 'lessonTip');
      this.hint = $(isPuzzle ? 'btnPzHint' : 'btnLessonHint');
      this.demo = $(isPuzzle ? 'btnPzAnswer' : 'btnLessonDemo');
      this.hint.onclick = () => this.demoMode ? this.demonstrate(this.step-1) : this.showHint();
      this.demo.onclick = () => this.demonstrate();
      $(isPuzzle ? 'btnPzRetry' : 'btnLessonReset').onclick = () => this.reset();
      $(isPuzzle ? 'btnPzNext' : 'btnNextLesson').onclick = () => this.next();
      this.canvas.onclick = e => {
        const pt = this.renderer.pointFromEvent(e);
        if (!pt) return toast('请点横线和竖线相交的地方。');
        if (this.board.board[pt.r][pt.c]) {
          if (this.marker) {
            this.resetHint();
            this.tell('小圆点表示这块棋的气，点同一块棋可以收起。',false,false);
          }
          this.renderer.inspect(this.board,pt.r,pt.c);
          this.draw();
        } else this.tryMove(pt);
      };
    }
    load(index,orientation=0) {
      this.index = index;
      this.orientation = orientation;
      const item = this.item = orientation ? window.ZEN_VARIANTS[index][orientation-1] : this.items[index];
      progress[this.key] = item.id;
      save();
      if (this.isPuzzle) {
        $('pzTitle').textContent = item.title;
        $('mobilePzTitle').textContent = item.title;
        $('mobileGoal').textContent = '黑先 · ' + item.goal;
        $('pzTier').textContent = item.tier;
        $('pzGoal').textContent = item.goal;
        $('pzDesc').textContent = item.desc;
        const variants = window.ZEN_VARIANTS?.[index] || [];
        $('btnVariant').hidden = !variants.length;
        $('btnVariant').textContent = orientation === variants.length ? '回原题' : '换方向';
        $('pzCounter').textContent = '黑先 · 第 ' + (index + 1) + ' / ' + puzzles.length + ' 题' +
          (orientation ? ' · 变式 ' + orientation : '');
        renderPuzzles();
      } else {
        $('lessonTitle').textContent = item.title;
        $('lessonStageTag').textContent = '第 ' + (index + 1) + ' 课';
        $('lessonNumber').innerHTML = goIcon('book') + item.stage;
        $('lessonProse').textContent = item.prose;
        $('lessonTask').textContent = item.tip;
        const related = puzzles.findIndex(p => p.id === item.practice);
        const link = $('relatedPuzzle');
        link.hidden = related < 0;
        if (related >= 0) {
          link.textContent = '练一练 · ' + puzzles[related].title;
          link.insertAdjacentHTML('beforeend',goIcon('next'));
          link.onclick = () => {
            resetFilters(puzzles[related].tier);
            puzzle.load(related);
            document.querySelector('[data-view="tsumego"]').click();
          };
        }
        loadQuiz(item.quiz);
        renderLessons();
      }
      this.reset();
    }
    reset() {
      clearTimeout(this.reply);
      this.rounds = [];
      this.branch = -1;
      if (!this.isPuzzle) $('lessonTask').textContent = this.item.tip;
      this.board.reset(9);
      for (const [r,c] of this.item.black) this.board.board[r][c] = 1;
      for (const [r,c] of this.item.white) this.board.board[r][c] = 2;
      this.lessonPaths = this.isPuzzle ? [] : [this.item,...(this.item.alternatives || [])];
      this.lines = this.isPuzzle ? this.item.solutions : this.lessonPaths.map(path=>path.demo);
      this.alternateNote = '';
      this.step = 0;
      this.marker = null;
      this.renderer.group = null;
      this.busy = false;
      this.demoMode = false;
      this.resetHint();
      this.demo.innerHTML = goIcon('play') + '演示';
      this.tell(this.isPuzzle ? '可自由试下，白棋会应对。点棋子数气。' : '试一试 · ' + this.item.tip, false, false);
      this.message.classList.add('initial');
      this.draw();
    }
    draw() {
      if (this.isPuzzle) this.updatePuzzleControls();
      if (!this.canvas.clientWidth) return;
      this.renderer.resize();
      this.renderer.render(this.board, { highlight: this.marker });
    }
    tell(text, warn = false, reveal = true) {
      this.message.classList.remove('initial','success');
      this.message.classList.toggle('warn',warn);
      this.message.textContent = text;
      if (reveal) revealFeedback(this.message, this.canvas);
    }
    next() {
      if (this.isPuzzle && dailyMode) {
        const {ids,done} = currentSet();
        if (done.length < ids.length) {
          const start = ids.indexOf(this.item.id) + 1;
          const next = ids.slice(start).concat(ids.slice(0,start)).find(id => !done.includes(id));
          if (next === this.item.id) return toast('这是今天最后一道未完成的题，点“重试”再试一次。');
          this.load(puzzles.findIndex(p => p.id === next));
          if (mobile.matches) window.scrollTo(0,0);
          return;
        }
        resetFilters();
        renderPuzzles();
        return toast('今天的三题都完成了！');
      }
      if (!this.isPuzzle) $('lessonQuery').value = '';
      const options = this.isPuzzle ? puzzles.filter(matches) : lessons;
      if (!options.length) {
        toast('当前列表已练完，回到全部题目。');
        resetFilters();
        this.load((this.index + 1) % puzzles.length);
      } else {
        const next = options.find(item => this.items.indexOf(item) > this.index) || options[0];
        if (this.items.indexOf(next) <= this.index) toast('已到最后一' + (this.isPuzzle ? '题' : '课') + '，从头再练一遍');
        this.load(this.items.indexOf(next));
      }
      if (mobile.matches) window.scrollTo(0,0);
    }
    resetHint() {
      this.clue = null;
      this.marker = null;
      this.hint.disabled = false;
      this.hint.innerHTML = goIcon('bulb') + '提示';
    }
    showHint() {
      if (this.busy) return;
      if (this.isPuzzle && this.finished) return this.tryFurther();
      this.renderer.group = null;
      if (this.marker) {
        this.resetHint();
        this.tell('轮到黑棋，试着自己找一找。');
      } else {
        const tip = this.clue || this.suggestion();
        if (tip.pass) this.tell(tip.note + ' 可以试试“停一手”。');
        else if (this.isPuzzle && !this.clue) {
          this.clue = tip;
          this.hint.innerHTML = goIcon('target') + '标位置';
          this.tell(tip.note + ' 还没找到？点“标位置”。');
        } else {
          this.marker = {r:tip.r,c:tip.c};
          this.hint.innerHTML = goIcon('close') + '收起';
          this.tell(tip.note + ' 试试 ' + position([tip.r,tip.c]) + '。');
        }
      }
      this.draw();
    }
    suggestion() {
      if (this.branch >= 0) return puzzleAI.hint(this.board,this.item);
      const [r,c] = this.lines[0][this.step];
      return {r,c,note:this.instruction()};
    }
    instruction() {
      if (this.isPuzzle) return this.item.hints[this.step / 2];
      const path = this.lessonPaths.find(item=>item.demo === this.lines[0]);
      return this.step === 0 ? this.item.tip : path.followups[this.step / 2 - 1];
    }
    playStep(move) {
      this.renderer.group = null;
      const [r,c] = move ? [move.r,move.c] : this.lines[0][this.step];
      const color = this.board.turn;
      const result = move?.pass ? this.board.pass() : this.board.play(r,c,color);
      if (!result.ok) throw Error(this.item.id + ': ' + result.reason);
      if (this.canvas.clientWidth) {
        if (move?.pass) cue('pass');
        else sound(r,c,9,result.captured.length);
      }
      this.marker = null;
      const point = move?.pass ? '停一手' : position([r,c]);
      const path = this.isPuzzle ? this.item : this.lessonPaths.find(item=>item.demo === this.lines[0]);
      const note = (color === 1 ? '黑 ' : '白 ') + point + ' · ' + (move ? move.note : path.steps[this.step]);
      this.step++;
      this.draw();
      if (!move?.pass) this.renderer.animateMove(r,c,color,result.captured);
      return note;
    }
    demonstrate(backTo) {
      if (!this.demoMode || backTo !== undefined || this.step === this.lines[0].length) {
        this.reset();
        if (backTo === 0) return;
        this.demoMode = true;
        if (this.isPuzzle) {
          add(progress.viewedPuzzles, this.item.id);
          save();
          renderPuzzles();
        }
        if (backTo !== undefined) {
          // Recreate the requested position without replaying all the sounds.
          while (this.step < backTo-1) {
            const [r,c] = this.lines[0][this.step++];
            this.board.play(r,c);
          }
        }
      }
      this.showDemoStep(this.playStep());
    }
    showDemoStep(note) {
      const total = this.lines[0].length;
      const finished = this.step === total;
      this.hint.innerHTML = goIcon('back') + '上一步';
      this.demo.innerHTML = goIcon(finished ? 'reset' : 'next') + (finished ? '重播' : '下一手');
      if (!this.isPuzzle) $('lessonTask').textContent = '示范 ' + this.step + ' / ' + total + '　' + note;
      this.tell('示范 ' + this.step + '/' + total + '　' + note +
        (finished ? '\n' + (this.isPuzzle ? this.item.winMsg + ' 点“继续下”试后续，或“重试”自己解题。' : '点“重置”自己下一遍，也可以做课后小测。') : ''));
    }
    get finished() {
      return this.branch < 0 && this.step === this.lines[0].length;
    }
    updatePuzzleControls() {
      const undo = $('btnPzUndo');
      const afterDemo = this.demoMode && this.finished;
      $('btnExplore').hidden = this.demoMode || this.busy || this.finished || this.branch >= 0;
      undo.disabled = !afterDemo && !this.rounds.length;
      undo.innerHTML = afterDemo ? goIcon('play') + '继续下' : goIcon('undo') + '悔棋';
      if (!this.demoMode && this.finished) this.hint.innerHTML = goIcon('play') + '继续下';
      $('pzSandbox').hidden = this.branch < 0;
      $('pzDesc').hidden = this.branch >= 0;
      if (this.branch < 0) return;
      const origin = this.rounds[this.branch];
      undo.disabled = this.step === origin.step;
      $('pzSandboxLabel').textContent = this.board.over ? '试下结束' :
        this.busy ? '白棋思考中…' : '自由试下 · ' + (this.step - origin.step) + ' 手';
      $('btnPzPass').disabled = this.busy || this.board.over;
      $('btnPzReturn').innerHTML = goIcon('reset') + (origin.demoMode ? '回到演示' :
        origin.step === origin.lines[0].length ? '回到解答' : '回到题解');
    }
    // Checkpoint before the player's move. One undo restores the entire
    // exchange, including any captures, a ko ban and still-valid solutions.
    remember() {
      this.rounds.push({board:this.board.clone(),step:this.step,lines:this.lines,demoMode:this.demoMode,
        alternateNote:this.alternateNote});
    }
    rewind(index) {
      if (!this.rounds[index]) return;
      clearTimeout(this.reply);
      const returning = index === this.branch;
      if (returning) this.branch = -1;
      Object.assign(this,this.rounds[index]);
      this.rounds.length = index;
      this.busy = false;
      this.renderer.group = null;
      this.resetHint();
      this.draw();
      cue('undo');
      if (this.demoMode) {
        const point = this.lines[0][this.step-1];
        this.showDemoStep('黑 ' + position(point) + ' · ' + this.item.steps[this.step-1]);
      } else if (this.finished) {
        this.tell('答对了！' + (this.alternateNote || this.item.winMsg) + ' 点“继续下”试试后续。');
        this.message.classList.add('success');
      } else if (returning) this.tell('已回到题解。' + (this.manualTrial ? '轮到黑棋。' : this.instruction()));
      else this.tell('已悔棋。轮到黑棋，换个点试试。');
    }
    beginTrial(manual = false) {
      this.branch = this.rounds.length;
      this.manualTrial = manual;
      this.remember();
      this.demoMode = false;
      this.renderer.group = null;
      this.demo.innerHTML = goIcon('play') + '演示';
      this.resetHint();
      if (manual) {
        this.draw();
        this.tell('你执黑，白棋由 AI 应对。试下不计入通关或错题，点“回到题解”继续答题。');
      }
    }
    // Departing from the recorded lines starts a live variation. Free play
    // never advances the puzzle or daily checklist, even after a capture.
    tryFurther(move,judgement) {
      if (this.busy || this.board.over) return;
      const starting = this.branch < 0;
      const exploring = starting && !this.finished;
      const miss = exploring && judgement?.type === 'miss';
      if (miss) {
        trackStudy(progress,'puzzles',this.item.id,false);
        add(progress.wrongPuzzles,this.item.id);
        save();
        renderPuzzles();
      }
      if (starting) this.beginTrial();
      else {
        this.remember();
        this.resetHint();
      }
      this.busy = true;
      this.hint.disabled = true;
      this.updatePuzzleControls();
      const black = move ? this.playStep(move) : '';
      const finish = () => {
        const white = this.board.over ? '' : this.playStep(puzzleAI.reply(this.board,this.item));
        this.busy = false;
        this.hint.disabled = this.board.over;
        this.updatePuzzleControls();
        const help = this.board.over ? '双方都停了一手。可悔棋或返回。' :
          miss ? '这手没达成目标，已收入错题。可以继续试下。' :
          exploring ? '题解未收录这条变化，暂不判错。可继续试下。' : '轮到黑棋。';
        this.tell([black,white,help].filter(Boolean).join('\n'));
      };
      if (this.board.over) finish();
      else {
        this.tell(black || '题解结束，看看白棋会怎么应。');
        this.reply = setTimeout(finish,540);
      }
    }
    tryMove({r,c}) {
      if (this.isPuzzle && this.finished) return this.tryFurther();
      if (this.demoMode) return toast('想自己下？点“' + (this.isPuzzle ? '重试' : '重置') + '”再开始。');
      if (this.busy) return;
      if (this.board.over) return this.tell('试下结束。可悔棋或返回。');
      const check = this.board.isLegal(r,c);
      if (!check.ok) return this.tell(check.reason,true);
      let lines = this.branch >= 0 ? [] : this.lines.filter(line => line[this.step][0] === r && line[this.step][1] === c);
      let alternate;
      if (!lines.length && this.isPuzzle) {
        if (this.branch >= 0) return this.tryFurther({r,c,note:puzzleAI.comment(this.board,this.item,r,c)});
        const verdict = puzzleAI.judge(this.board,this.item,r,c);
        if (verdict.type !== 'success') return this.tryFurther({r,c,note:verdict.note},verdict);
        // Equivalent solutions are valid for this attempt only.
        alternate = verdict.note;
        lines = [this.lines[0].slice(0,this.step).concat([[r,c]])];
      } else if (!lines.length) {
        cue('retry');
        const help = this.step ? this.instruction() : '这个点可以下。跟着本课练一练。' + this.item.tip;
        return this.tell(position([r,c]) + ' · ' + help, true);
      }
      if (this.isPuzzle) this.remember();
      if (alternate) this.alternateNote = alternate;
      this.lines = lines;
      this.busy = true;
      this.resetHint();
      this.hint.disabled = true;
      const note = this.playStep(alternate ? {r,c,note:alternate} : null);
      const reply = () => {
        let text = note;
        if (this.step < this.lines[0].length) {
          // Rotate distinct white replies on retries. Demonstrations always
          // use the first line so that stepping back is deterministic.
          const replies = [...new Map(this.lines.map(line => {
            const pt = line[this.step];
            return [pt.join(','),pt];
          })).values()];
          const prefix = this.item.id + ':' + this.lines[0].slice(0,this.step).join('/');
          const count = this.replyCount.get(prefix) || 0;
          const [wr,wc] = replies[count % replies.length];
          if (replies.length > 1) this.replyCount.set(prefix,count + 1);
          this.lines = this.lines.filter(line => line[this.step][0] === wr && line[this.step][1] === wc);
          text += '\n' + this.playStep();
        }
        const finished = this.step === this.lines[0].length;
        if (finished && this.isPuzzle) {
          trackStudy(progress,'puzzles',this.item.id,true);
          add(progress.solvedPuzzles,this.item.id);
          remove(progress.wrongPuzzles,this.item.id);
          const today = daily();
          if (today.ids.includes(this.item.id)) add(today.done,this.item.id);
          if (dailyMode && replay && today.ids.includes(this.item.id)) add(replay,this.item.id);
          if (this.canvas.clientWidth) cue(dailyMode && currentSet().done.length === 3 ? 'complete' : 'correct');
          save();
          renderPuzzles();
          this.tell('答对了！' + (this.alternateNote || this.item.winMsg) + ' 点“继续下”试试后续。');
          this.message.classList.add('success');
        } else if (finished) {
          this.tell(text + '\n练习完成，做道小测巩固一下吧。');
          $('lessonTask').textContent = '练习完成 · 试着回答棋盘下方的小测。';
          $('lessonQuiz').open = true;
        } else {
          const next = this.isPuzzle ? '轮到黑棋，接下来怎么走？' : this.instruction();
          if (!this.isPuzzle) $('lessonTask').textContent = next;
          this.tell(text + '\n' + next);
        }
        this.hint.disabled = this.busy = finished && !this.isPuzzle;
        if (this.isPuzzle) this.updatePuzzleControls();
      };
      if (this.step === this.lines[0].length) reply();
      else {
        this.tell(note);
        this.reply = setTimeout(reply, 540);
      }
    }
  }

  const puzzle = new Session(true);
  const lesson = new Session(false);
  $('btnVariant').onclick = () => {
    const count = window.ZEN_VARIANTS[puzzle.index].length;
    puzzle.load(puzzle.index,(puzzle.orientation+1)%(count+1));
    toast(puzzle.orientation ? '换个方向练，目标不变。' : '已回到原题。');
  };
  $('btnExplore').onclick = () => puzzle.beginTrial(true);
  $('btnPzUndo').onclick = () => puzzle.demoMode ? puzzle.tryFurther() : puzzle.rewind(puzzle.rounds.length-1);
  $('btnPzReturn').onclick = () => puzzle.rewind(puzzle.branch);
  $('btnPzPass').onclick = () => puzzle.tryFurther({pass:true,note:'让白棋先走。'});
  $('bookmark').onclick = () => {
    const list = progress.favorites;
    const id = puzzle.item.id;
    (list.includes(id) ? remove : add)(list,id);
    toast(list.includes(id) ? '已加入收藏' : '已取消收藏');
    save();
    renderPuzzles();
  };
  function loadDaily() {
    const {ids,done} = currentSet();
    const id = ids.find(id => !done.includes(id)) || ids[0];
    puzzle.load(puzzles.findIndex(p => p.id === id));
    if (mobile.matches) window.scrollTo(0,0);
  }
  $('dailyStart').onclick = () => {
    if (dailyMode) {
      resetFilters();
      renderPuzzles();
      toast('已退出，今日进度已保留');
    } else {
      resetFilters();
      dailyMode = true;
      replay = daily().done.length === 3 ? [] : null;
      loadDaily();
    }
  };
  for (const name of new Set(puzzles.map(p => p.topic).filter(Boolean))) {
    $('topic').add(new Option(name,name));
  }
  $('puzzleQuery').oninput = () => { dailyMode = false; renderPuzzles(); };
  $('lessonQuery').oninput = renderLessons;
  function chooseFirst() {
    dailyMode = false;
    const idx = puzzles.findIndex(matches);
    if (idx === -1 || matches(puzzle.item)) renderPuzzles();
    else puzzle.load(idx);
  }
  $('topic').onchange = chooseFirst;
  $('puzzleFilters').onclick = e => {
    const button = e.target.closest('[data-cat]');
    if (!button) return;
    filter = button.dataset.cat;
    if (filter === 'all') resetFilters();
    chooseFirst();
  };
  $('randomPz').onclick = () => {
    const pool = puzzles.filter(matches);
    const rest = pool.filter(p => p.id !== puzzle.item.id);
    const choices = rest.length ? rest : pool;
    if (!choices.length) return toast('当前筛选下没有题目。');
    puzzle.load(puzzles.indexOf(choices[Math.floor(Math.random()*choices.length)]));
    closeLibrary();
    if (mobile.matches) window.scrollTo(0,0);
  };
  $('nextUnlearned').onclick = () => {
    const remain = lessons.filter(l => !progress.doneLessons.includes(l.id));
    if (!remain.length) return toast('全部课程都已掌握！');
    const item = remain.find(l => lessons.indexOf(l) > lesson.index) || remain[0];
    $('lessonQuery').value = '';
    lesson.load(lessons.indexOf(item));
    closeLibrary();
    if (mobile.matches) window.scrollTo(0,0);
  };
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) return;
    const old = progress.daily;
    if (old !== daily()) { dailyMode = false; renderPuzzles(); }
  });
  $('btnMarkLesson').onclick = () => setMastered(!progress.doneLessons.includes(lesson.item.id));
  for (const session of [puzzle,lesson]) {
    const index = session.items.findIndex(x => x.id === progress[session.key]);
    session.load(Math.max(0,index));
  }
  function openLesson(id) {
    const index = lessons.findIndex(item => item.id === id);
    if (index < 0) return;
    $('lessonQuery').value = '';
    lesson.load(index);
    document.querySelector('[data-view="guide"]').click();
  }
  function refresh() {
    for (const session of [puzzle,lesson]) {
      session.draw();
      if (session.canvas.clientWidth) revealItem($(session.isPuzzle ? 'puzzleList' : 'guideSidebar'));
    }
  }
  return {refresh,openLesson};
}
