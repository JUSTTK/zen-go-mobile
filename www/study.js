// Both study modes use the same rules and coordinates as a live game.
function setupStudy({ $, GoEngine, GoBoardRenderer, coordStr, progress, save, sound, toast, revealFeedback }) {
  const puzzles = window.ZEN_PUZZLES;
  const lessons = window.ZEN_LESSONS;
  const practiceForLesson = {
    l10:'p11', l11:'p13', l1:'p1', l12:'p16', l13:'p3', l14:'p19', l5:'p18',
    l15:'p2', l2:'p20', l4:'p4', l16:'p23', l17:'p21', l18:'p7', l19:'p27',
    l21:'p17', l22:'p24', l25:'p30', l6:'p32', l8:'p37'
  };
  const add = (list, id) => { if (!list.includes(id)) list.push(id); };
  const remove = (list, id) => { if (list.includes(id)) list.splice(list.indexOf(id), 1); };
  const position = ([r,c]) => coordStr(r, c, 9);
  const pad = n => String(n).padStart(2, '0');
  const mobile = matchMedia('(max-width:820px)');
  let filter = 'all';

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
    if (!e.target.closest('.library, [data-library]') || e.target.closest('[data-fold]')) closeLibrary();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLibrary(); });
  window.addEventListener('resize', () => { if (!mobile.matches) closeLibrary(); });

  function matches(p) {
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
    $('puzzleStats').textContent = '已解 ' + progress.solvedPuzzles.length + ' / ' + puzzles.length;
    $('puzzleFilters').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.cat === filter);
      b.setAttribute('aria-pressed', b.dataset.cat === filter);
    });
    const list = $('puzzleList');
    list.replaceChildren();
    puzzles.forEach((p, i) => {
      if (!matches(p)) return;
      const retry = progress.wrongPuzzles.includes(p.id);
      const solved = progress.solvedPuzzles.includes(p.id);
      const viewed = progress.viewedPuzzles.includes(p.id);
      list.append(catalogButton(i, p, puzzle, retry ? '再练' : solved ? '已解' : viewed ? '看过演示' : p.tier,
        retry ? 'retry' : solved ? 'done' : ''));
    });
    if (!list.childElementCount) list.innerHTML = '<p>还没有错题。答错的题会收在这里，做对后会自动移出。</p>';
    revealItem(list);
  }

  function renderLessons() {
    const list = $('guideSidebar');
    list.replaceChildren();
    let stage = '';
    lessons.forEach((l, i) => {
      if (l.stage !== stage) {
        stage = l.stage;
        const label = document.createElement('h3');
        label.textContent = stage;
        list.append(label);
      }
      const done = progress.doneLessons.includes(l.id);
      list.append(catalogButton(i, l, lesson, done ? '已掌握' : '', done ? 'done' : ''));
    });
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
        const correct = i === quiz.answer;
        button.className = correct ? 'active' : 'wrong';
        $('quizResult').className = correct ? '' : 'warn';
        $('quizResult').textContent = correct ? '答对了！' + quiz.explain : '再想一想。' + quiz.explain;
        if (correct) {
          setMastered(true);
          for (const b of answers.children) if (b !== button) b.disabled = true;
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
      this.renderer = new GoBoardRenderer(this.canvas, () => 9);
      this.message = $(isPuzzle ? 'pzFeedback' : 'lessonTip');
      this.hint = $(isPuzzle ? 'btnPzHint' : 'btnLessonHint');
      this.demo = $(isPuzzle ? 'btnPzAnswer' : 'btnLessonDemo');
      this.hint.onclick = () => this.showHint();
      this.demo.onclick = () => this.demonstrate();
      $(isPuzzle ? 'btnPzRetry' : 'btnLessonReset').onclick = () => this.reset();
      $(isPuzzle ? 'btnPzNext' : 'btnNextLesson').onclick = () => this.next();
      this.canvas.onclick = e => {
        const pt = this.renderer.pointFromEvent(e);
        if (!pt) return toast('请点横线和竖线相交的地方。');
        if (this.board.board[pt.r][pt.c]) {
          this.marker = null;
          this.renderer.inspect(this.board,pt.r,pt.c);
          this.draw();
        } else this.tryMove(pt);
      };
    }
    load(index) {
      this.index = index;
      const item = this.item = this.items[index];
      progress[this.key] = item.id;
      save();
      if (this.isPuzzle) {
        $('pzTitle').textContent = item.title;
        $('mobilePzTitle').textContent = item.title;
        $('mobileGoal').textContent = '黑先 · ' + item.goal;
        $('pzTier').textContent = item.tier;
        $('pzGoal').textContent = item.goal;
        $('pzDesc').textContent = item.desc;
        $('pzCounter').textContent = '黑先 · 第 ' + (index + 1) + ' / ' + puzzles.length + ' 题';
        renderPuzzles();
      } else {
        $('lessonTitle').textContent = item.title;
        $('lessonStageTag').textContent = '第 ' + (index + 1) + ' 课';
        $('lessonNumber').innerHTML = goIcon('book') + item.stage;
        $('lessonProse').textContent = item.prose;
        $('lessonTask').textContent = item.tip;
        const related = puzzles.findIndex(p => p.id === practiceForLesson[item.id]);
        const link = $('relatedPuzzle');
        link.hidden = related < 0;
        if (related >= 0) {
          link.textContent = '练一练 · ' + puzzles[related].title;
          link.insertAdjacentHTML('beforeend',goIcon('next'));
          link.onclick = () => {
            filter = puzzles[related].tier;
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
      if (!this.isPuzzle) $('lessonTask').textContent = this.item.tip;
      this.board.reset(9);
      for (const [r,c] of this.item.black) this.board.board[r][c] = 1;
      for (const [r,c] of this.item.white) this.board.board[r][c] = 2;
      this.lines = this.isPuzzle ? this.item.solutions : [this.item.demo];
      this.step = 0;
      this.marker = null;
      this.renderer.group = null;
      this.busy = false;
      this.demoMode = false;
      this.hint.disabled = false;
      this.demo.innerHTML = goIcon('play') + '演示';
      this.tell(this.isPuzzle ? '点棋子可以数气。需要时点“提示”找落点。' : '试一试 · ' + this.item.tip, false, false);
      this.message.classList.add('initial');
      this.draw();
    }
    draw() {
      if (!this.canvas.clientWidth) return;
      this.renderer.resize();
      this.renderer.render(this.board, { highlight: this.marker });
    }
    tell(text, warn = false, reveal = true) {
      this.message.classList.remove('initial');
      this.message.classList.toggle('warn',warn);
      this.message.textContent = text;
      if (reveal) revealFeedback(this.message, this.canvas);
    }
    next() {
      const options = this.isPuzzle ? puzzles.filter(matches) : lessons;
      if (!options.length) {
        toast('错题已练完，回到全部题目');
        filter = 'all';
        this.load((this.index + 1) % puzzles.length);
      } else {
        const next = options.find(item => this.items.indexOf(item) > this.index) || options[0];
        if (this.items.indexOf(next) <= this.index) toast('已到最后一' + (this.isPuzzle ? '题' : '课') + '，从头再练一遍');
        this.load(this.items.indexOf(next));
      }
      if (mobile.matches) window.scrollTo(0,0);
    }
    showHint() {
      if (this.busy || this.demoMode) return;
      this.renderer.group = null;
      const [r,c] = this.lines[0][this.step];
      if (!this.marker) {
        this.marker = {r,c};
        const clue = this.instruction();
        this.tell(clue + ' 试试 ' + position([r,c]) + '。');
        this.draw();
      } else {
        this.marker = null;
        this.draw();
        this.tell('轮到黑棋，试着自己找一找。');
      }
    }
    instruction() {
      if (this.isPuzzle) return this.item.hints[this.step / 2];
      return this.step === 0 ? this.item.tip : this.item.followups[this.step / 2 - 1];
    }
    playStep() {
      this.renderer.group = null;
      const [r,c] = this.lines[0][this.step];
      const color = this.board.turn;
      const result = this.board.play(r,c,color);
      if (!result.ok) throw Error(this.item.id + ': ' + result.reason);
      sound(r,c,9,result.captured.length > 0);
      this.marker = null;
      const note = (color === 1 ? '黑 ' : '白 ') + position([r,c]) + ' · ' + this.item.steps[this.step++];
      this.draw();
      return note;
    }
    demonstrate() {
      if (!this.demoMode || this.step === this.lines[0].length) {
        this.reset();
        this.demoMode = true;
        this.hint.disabled = true;
        if (this.isPuzzle) {
          add(progress.viewedPuzzles, this.item.id);
          save();
          renderPuzzles();
        }
      }
      const note = this.playStep();
      const total = this.lines[0].length;
      const finished = this.step === total;
      this.demo.innerHTML = goIcon(finished ? 'reset' : 'next') + (finished ? '重播' : '下一手');
      this.tell('示范 ' + this.step + '/' + total + '　' + note +
        (finished ? '\n' + (this.isPuzzle ? this.item.winMsg + ' 点“重试”自己下一遍。' : '点“重置”自己下一遍，也可以做课后小测。') : ''));
    }
    tryMove({r,c}) {
      if (this.demoMode) return toast('想自己下？点“' + (this.isPuzzle ? '重试' : '重置') + '”再开始。');
      if (this.busy) return;
      const check = this.board.isLegal(r,c);
      if (!check.ok) return this.tell(check.reason,true);
      const lines = this.lines.filter(line => line[this.step][0] === r && line[this.step][1] === c);
      if (!lines.length) {
        if (this.isPuzzle) {
          add(progress.wrongPuzzles,this.item.id);
          save();
          renderPuzzles();
        }
        const help = this.step ? this.instruction() :
          this.isPuzzle ? this.item.failMsg : '这个点可以下。跟着本课练一练。' + this.item.tip;
        return this.tell(position([r,c]) + ' · ' + help, true);
      }
      this.lines = lines;
      this.busy = true;
      this.hint.disabled = true;
      const note = this.playStep();
      const reply = () => {
        let text = note;
        if (this.step < this.lines[0].length) {
          const [wr,wc] = this.lines[0][this.step];
          this.lines = this.lines.filter(line => line[this.step][0] === wr && line[this.step][1] === wc);
          text += '\n' + this.playStep();
        }
        const finished = this.step === this.lines[0].length;
        if (finished && this.isPuzzle) {
          add(progress.solvedPuzzles,this.item.id);
          remove(progress.wrongPuzzles,this.item.id);
          save();
          renderPuzzles();
          this.tell('答对了！' + this.item.winMsg);
        } else if (finished) {
          this.tell(text + '\n练习完成，做道小测巩固一下吧。');
          $('lessonQuiz').open = true;
        } else {
          const next = this.isPuzzle ? '轮到黑棋，接下来怎么走？' : this.instruction();
          if (!this.isPuzzle) $('lessonTask').textContent = next;
          this.tell(text + '\n' + next);
        }
        this.hint.disabled = this.busy = finished;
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
  $('puzzleFilters').onclick = e => {
    const button = e.target.closest('[data-cat]');
    if (!button) return;
    filter = button.dataset.cat;
    const idx = puzzles.findIndex(matches);
    if (idx === -1 || matches(puzzle.item)) renderPuzzles();
    else puzzle.load(idx);
  };
  $('btnMarkLesson').onclick = () => setMastered(!progress.doneLessons.includes(lesson.item.id));
  for (const session of [puzzle,lesson]) {
    const index = session.items.findIndex(x => x.id === progress[session.key]);
    session.load(Math.max(0,index));
  }
  return () => {
    for (const session of [puzzle,lesson]) {
      session.draw();
      if (session.canvas.clientWidth) revealItem($(session.isPuzzle ? 'puzzleList' : 'guideSidebar'));
    }
  };
}
