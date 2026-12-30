// The renderer works in unscaled CSS pixels. The canvas rectangle already
// includes this transform, so all point picking goes through pointFromEvent.
function setupBoardZoom(canvas, button, cancelTap) {
  const fingers = new Map();
  let enabled = false, scale = 1, x = 0, y = 0;
  let anchor, multi = false, moved = false;
  const stage = canvas.parentElement;
  const clamp = (value,low,high) => Math.max(low,Math.min(high,value));
  function apply() {
    const min = stage.clientWidth * (1-scale);
    x = clamp(x,min,0);
    y = clamp(y,min,0);
    canvas.style.transform = scale === 1 ? '' : 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    canvas.classList.toggle('zoomed',scale > 1);
    button.textContent = scale > 1 ? '还原棋盘' : '放大棋盘';
    button.setAttribute('aria-pressed',scale > 1);
  }
  function reset() {
    fingers.clear();
    scale = 1;
    x = y = 0;
    multi = moved = false;
    apply();
  }
  button.onclick = () => {
    if (scale > 1) return reset();
    scale = 2;
    x = y = -stage.clientWidth/2;
    apply();
  };
  function position() {
    const [a,b=a] = fingers.values();
    const rect = stage.getBoundingClientRect();
    return {cx:(a.x+b.x)/2-rect.left,cy:(a.y+b.y)/2-rect.top,
      distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function stop(e) {
    cancelTap();
    e.stopImmediatePropagation();
  }
  canvas.addEventListener('pointerdown', e => {
    if (!enabled || e.button !== 0) return;
    if (!fingers.size) multi = moved = false;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture(e.pointerId);
    anchor = {...position(),x,y,scale};
    multi ||= fingers.size > 1;
    if (multi || scale > 1) stop(e);
  },true);
  canvas.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId) || (!multi && scale === 1)) return;
    stop(e);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const {cx,cy,distance} = position();
    if (!multi && !moved && Math.hypot(cx-anchor.cx,cy-anchor.cy)<6) return;
    moved = true;
    scale = clamp(anchor.scale * distance/anchor.distance,1,3);
    x = cx - (anchor.cx-anchor.x)*scale/anchor.scale;
    y = cy - (anchor.cy-anchor.y)*scale/anchor.scale;
    apply();
  },true);
  function finish(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size) anchor = {...position(),x,y,scale};
    if (!multi && scale === 1) return;
    stop(e);
    if (e.type === 'pointerup' && !multi && !moved) {
      canvas.dispatchEvent(new MouseEvent('click',{clientX:e.clientX,clientY:e.clientY}));
    }
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,finish,true);
  // Suppress the browser's compatibility click after a drag, pinch or
  // synthesized tap, including the last finger when pinching back to 1×.
  canvas.addEventListener('click', e => {
    if (enabled && e.detail && (multi || scale > 1)) e.stopImmediatePropagation();
  },true);
  canvas.addEventListener('keydown', e => {
    if (scale > 1 && e.key.startsWith('Arrow')) reset();
  },true);
  return {reset,enable(value) {
    if (value !== enabled) reset();
    enabled = value;
    button.hidden = !enabled;
    canvas.classList.toggle('can-zoom',enabled);
  }};
}

// Only mark chains touching the proposed move. Show a short variation on
// request. Never draw through real stones or place a ghost on a captured point.
function drawCoachPath(ctx,board,{moves,preview},pad,cell) {
  const first = moves[0];
  if (!first || first.pass) return;
  const xy = v => pad + v * cell;
  const circle = (x,y,r) => {
    ctx.beginPath();
    ctx.arc(x,y,r*cell,0,Math.PI*2);
  };
  ctx.save();
  const seen = new Set();
  for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    const r = first.r+dr, c = first.c+dc;
    if (!board.board[r]?.[c] || seen.has(r*32+c)) continue;
    const group = board.getGroup(r,c);
    if (group.liberties.size > 2) continue;
    for (const [i,j] of group.stones) {
      seen.add(i*32+j);
      circle(xy(j),xy(i),.37);
      ctx.strokeStyle = group.liberties.size === 1 ? '#e34930' : '#db9f20';
      ctx.lineWidth = Math.max(1.6,cell*.065);
      ctx.stroke();
    }
  }
  ctx.lineWidth = Math.max(1.6,cell*.066);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + Math.max(10,cell*.46) + 'px sans-serif';
  let prev;
  const occupied = new Set();
  for (const [i,m] of moves.entries()) {
    const key = m.r*32+m.c;
    if (m.pass || board.board[m.r][m.c] || occupied.has(key)) break;
    occupied.add(key);
    const x = xy(m.c), y = xy(m.r);
    if (prev) {
      const dx = x-prev.x, dy = y-prev.y;
      const len = Math.hypot(dx,dy);
      if (len > 1.3*cell && len < 4.4*cell) {
        const steps = Math.ceil(len/cell*3);
        let clear = true;
        for (let k=1; k<steps; k++) {
          const r = Math.round(m.r-dy*k/(steps*cell)), c = Math.round(m.c-dx*k/(steps*cell));
          if (board.board[r][c] || (occupied.has(r*32+c) && r*32+c !== key && r*32+c !== prev.key)) clear = false;
        }
        if (clear) {
          ctx.save();
          ctx.translate(x,y);
          ctx.rotate(Math.atan2(dy,dx));
          ctx.strokeStyle = '#225d93';
          ctx.lineWidth = Math.max(1.6,cell*.05);
          ctx.beginPath();
          ctx.moveTo(-len+.43*cell,0);
          ctx.lineTo(-.44*cell,0);
          ctx.lineTo(-.61*cell,-.11*cell);
          ctx.moveTo(-.44*cell,0);
          ctx.lineTo(-.61*cell,.11*cell);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    prev = {x,y,key};
    if (preview && !i) continue;
    circle(x,y,.36);
    const shade = i ? '#225d93' : '#007352';
    ctx.fillStyle = '#fffae7ed';
    ctx.fill();
    ctx.strokeStyle = shade;
    ctx.stroke();
    if (moves.length > 1) {
      ctx.fillStyle = shade;
      ctx.fillText(i+1,x,y+cell*.024);
    }
  }
  ctx.restore();
}
