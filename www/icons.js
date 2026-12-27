// Line icons use currentColor so the same artwork works on paper and in night mode.
const goIcon = (() => {
  const paths = {
    tutor: '<path d="m2 9 10-5 10 5-10 5L2 9Zm4 2v5q6 5 12 0v-5m4-2v7"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    route: '<path d="M7 6h9a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h9m-2-3 3 3-3 3"/><circle cx="5" cy="6" r="2"/>',
    focus: '<path d="M3 9V4a1 1 0 011-1h5m6 0h5a1 1 0 011 1v5m0 6v5a1 1 0 01-1 1h-5m-6 0H4a1 1 0 01-1-1v-5"/><circle cx="12" cy="12" r="3"/>',
    shrink: '<path d="M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6"/>',
    save: '<path d="M6 21V5a2 2 0 012-2h8a2 2 0 012 2v16l-6-4Z"/>',
    search: '<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>',
    day: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M19 5l-1.4 1.4"/>',
    rain: '<path d="M5 14a4 4 0 01-.2-8A6.5 6.5 0 0117 7a3.5 3.5 0 012 7M9 12l-3 7m8-7-4 10m8-8-2 5"/>',
    shuffle: '<path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3m0-18 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3"/>',
    end: '<path d="m6 6 7 6-7 6m12-13v14"/>',
    branch: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M6 9v6m0-2c6 0 12 1 12-4"/>',
    board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/><circle cx="9" cy="9" r="2.4" fill="currentColor"/><circle cx="15" cy="15" r="2.4" fill="var(--paper)"/>',
    puzzle: '<path d="M3 9V5a2 2 0 012-2h4a3 3 0 106 0h4a2 2 0 012 2v4a3 3 0 100 6v4a2 2 0 01-2 2h-4a3 3 0 10-6 0H5a2 2 0 01-2-2v-4a3 3 0 100-6Z"/>',
    book: '<path d="M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15"/>',
    sound: '<path d="M3 9v6h4l5 4V5L7 9Zm13-1a6 6 0 010 8m3-11a10 10 0 010 14"/>',
    mute: '<path d="M3 9v6h4l5 4V5L7 9Zm13 1 5 5m0-5-5 5"/>',
    leaf: '<path d="M4.8 18.7C1 12 5.1 7 11 6c3.3-.6 6.6-1 9-4 2 10-.3 21-12.5 18M3 22c2-5 6-8 11-11"/>',
    settings: '<path d="M9.6 3.5 10 2h4l.6 2.3 2.5 1.4 2.3-.6 2 3.5-1.7 1.7v3.3l1.7 1.8-2 3.5-2.3-.6-2.5 1.4L14 22h-4l-.6-2.3-2.5-1.4-2.3.6-2-3.5 1.7-1.8v-3.3L2.6 8.6l2-3.5 2.3.6 2.5-1.4Z"/><circle cx="12" cy="12" r="3.5"/>',
    undo: '<path d="M8 4 3 9l5 5M3 9h12a6 6 0 010 12h-4"/>',
    bulb: '<path d="M9.5 18h5M10 21h4M9 15.5c0-2-3.5-3.5-3.5-7A6.5 6.5 0 0118.5 8.5c0 3.5-3.5 5-3.5 7M9 9a3 3 0 013-3"/>',
    chart: '<path d="M12 3v9h9A9 9 0 1112 3ZM16 3.5A8 8 0 0120.5 8H16Z"/>',
    skip: '<path d="M5 5v14l11-7Zm14 0v14"/>',
    plus: '<path d="M4 12h16M12 4v16"/>',
    feather: '<path d="m3 21 11-11M6 18v-5l9-9a4.2 4.2 0 016 6l-3 3h-4l2 2-3 3ZM4 21h16"/>',
    history: '<path d="M3 4v6h6M3 10a9 9 0 113 9M12 7v5l3 2"/>',
    review: '<path d="M3 3v17h18M7 15v-4m5 4V5m5 10V8"/>',
    export: '<path d="M12 16V3m5 5-5-5-5 5M4 14v5a2 2 0 002 2h12a2 2 0 002-2v-5"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    next: '<path d="m9 6 6 6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    list: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1"/>',
    play: '<path d="M6 4v16l14-8Z"/>',
    reset: '<path d="M4 4v6h6M4 10a8.5 8.5 0 113 9"/>',
    quiz: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 116 0c0 2-3 2-3 4.5M12 17h.01"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3m10 7h-3m-7 10v-3M2 12h3"/>'
  };
  return name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
})();
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', goIcon(el.dataset.icon)));
document.querySelectorAll('.modal-head button').forEach(el => {
  el.setAttribute('aria-label', '关闭');
  el.innerHTML = goIcon('close');
});
