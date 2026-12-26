// Web Audio is optional. Nothing starts until a real input gesture unlocks it.
function createGoAudio(prefs) {
  'use strict';

  const clips = new Map();
  const voices = new Set();
  const beds = new Map();
  let context, effects, pending, unlocked = false, away = false;
  let lastStrike = -1;
  const muted = () => away || document.hidden;
  const level = (value, fallback) => Math.min(100, Math.max(0, Number.isFinite(value) ? value : fallback)) / 100;
  const effectLevel = () => prefs.sound ? level(prefs.volume, 72) : 0;
  const bedLevel = () => prefs.ambient ? level(prefs.ambientVolume, 38) : 0;

  // A tap is a short noisy contact plus several inharmonic modes of a
  // vibrating plate. Keep the modes fixed for a material, and vary the
  // impact position and force at playback. Times are in seconds.
  //                body Hz, decay, brightness, transient
  const bodies = {
    kaya:     [323, .023, 1.00, .67],
    bamboo:   [406, .017, 1.24, .77],
    walnut:   [244, .030, .79, .51],
    paper:    [298, .013, .57, 1.10],
    bowl:     [751, .015, 1.30, .42],
    undo:     [316, .010, .51, .96],
    pass:     [248, .016, .58, .44],
    retry:    [195, .012, .70, .50],
    correct:  [536, .022, 1.12, .35],
    complete: [480, .036, 1.22, .31]
  };

  function tap(name) {
    if (clips.has(name)) return clips.get(name);
    const [pitch, decay, brightness, noise] = bodies[name];
    const hz = Math.min(context.sampleRate, 48000);
    const clip = context.createBuffer(1, Math.ceil(decay * 7 * hz), hz);
    const data = clip.getChannelData(0);
    // Damped oscillator recurrence avoids per-sample sin/exp on mobile.
    function mode(freq, amplitude, life, start = 0) {
      const w = 2 * Math.PI * freq / hz;
      const fade = Math.exp(-1 / (life * hz));
      const coefficient = 2 * fade * Math.cos(w);
      let previous = 0, current = amplitude * Math.sin(w);
      const limit = Math.min(data.length, Math.ceil((start + life * 7) * hz));
      for (let i = Math.round(start * hz); i < limit; i++) {
        data[i] += current;
        const next = coefficient * current - fade * fade * previous;
        previous = current;
        current = next;
      }
    }
    mode(pitch * .91, .37, decay * .83);
    mode(pitch * 1.65, .31, decay * .67);
    mode(pitch * 2.77, .46 * brightness, decay * .53);
    mode(pitch * 4.13, .34 * brightness, decay * .35);
    mode(2180 * brightness, .54 * brightness, .0028);
    mode(3640 * brightness, .39 * brightness, .0019);
    mode(3910 * brightness, .19 * brightness, .0035);
    mode(5130 * brightness, .11 * brightness, .0016);
    // Tiny secondary impact as the stone settles.
    mode(3590 * brightness, .24, .002, .0027);
    mode(1820 * brightness, .21, .003, name === 'bowl' ? .012 : .005);
    let low = 0, base = 0, peak = 0, burst = noise * 2.25;
    const fall = Math.exp(-1 / (hz * (name === 'undo' || name === 'paper' ? .010 : .003)));
    for (let i = 0; i < data.length; i++) {
      low += .59 * (Math.random() * 2 - 1 - low);
      base += .16 * (low - base);
      data[i] += (low - base) * burst;
      burst *= fall;
      data[i] *= Math.min(1, i / (.0003 * hz));
    }
    // Early reflections diffuse the click without a sustained note.
    const offsets = [.0037, .0053, .0086, .012, .0157, .021, .026, .034, .039, .046];
    for (let j = 0; j < offsets.length; j++) {
      const offset = Math.round(hz * offsets[j]);
      const reflect = .13 * Math.exp(-offset / (hz * decay)) * (j % 2 ? 1 : -1);
      for (let i = data.length - 1; i >= offset; i--) data[i] += data[i-offset] * reflect;
    }
    for (let i = 0; i < data.length; i++) {
      data[i] *= Math.min(1, (data.length - 1 - i) / (.010 * hz));
      peak = Math.max(peak, Math.abs(data[i]));
    }
    for (let i = 0; i < data.length; i++) data[i] /= peak;
    clips.set(name, clip);
    return clip;
  }

  // Render each soundscape once, only when selected. A low sample rate is
  // sufficient for these soft sounds and keeps both stereo loops under 3 MB.
  function* renderAmbience(name) {
    const rain = name === 'rain';
    const hz = 16000, length = hz * 10, overlap = hz / 4;
    const bed = context.createBuffer(2, length, hz);
    for (let channel = 0; channel < 2; channel++) {
      const data = bed.getChannelData(channel);
      let leaves = 0, air = 0, rumble = 0, gust = .5, target = .6, drop = 0;
      for (let i = 0; i < length + overlap; i++) {
        if (i && i % 16384 === 0) yield;
        if (!(i % (hz / 2))) target = .35 + Math.random() * .65;
        gust += .00015 * (target - gust);
        const white = Math.random() * 2 - 1;
        leaves += .56 * (white - leaves);
        air += .105 * (leaves - air);
        rumble += .019 * (air - rumble);
        // Sparse droplets excite a brief wash of high frequencies.
        if (rain && Math.random() < .002) drop = Math.random() * .28;
        drop *= .991;
        const value = rain
          ? (air - rumble) * .052 + (leaves - air) * (.037 + .018 * gust + drop)
          : (air - rumble) * (.088 + .095 * gust) + (leaves - air) * .02 * gust;
        if (i < length) data[i] = value;
        else {
          // Wrap a quarter second of the tail into the start at equal power.
          const j = i - length, angle = j / overlap * Math.PI / 2;
          data[j] = value * Math.cos(angle) + data[j] * Math.sin(angle);
        }
      }
    }
    clips.set(name, bed);
  }

  // Generate in slices so the first gesture after launch never blocks on
  // ten seconds of stereo PCM. Keep playing the old bed until the new one
  // is ready; the mixer will then crossfade them.
  function prepareBed(name) {
    const iterator = renderAmbience(name);
    const next = () => {
      if (!iterator.next().done) pending.timer = setTimeout(next, 0);
      else {
        pending = null;
        sync();
      }
    };
    pending = { name, timer: setTimeout(next, 0) };
  }
  function cancelPending() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
  }

  function fadeTo(gain, value, duration) {
    gain.cancelScheduledValues(context.currentTime);
    gain.setTargetAtTime(value, context.currentTime, duration);
  }

  function stopBed(name) {
    const bed = beds.get(name);
    if (!bed) return;
    clearTimeout(bed.timer);
    bed.source.stop();
    bed.source.disconnect();
    bed.bus.disconnect();
    beds.delete(name);
  }

  function mix() {
    fadeTo(effects.gain, effectLevel(), .008);
    const bedName = prefs.ambience === 'rain' ? 'rain' : 'wind';
    const volume = bedLevel();
    if (pending && (!volume || pending.name !== bedName)) cancelPending();
    if (volume && !clips.has(bedName)) {
      if (!pending) prepareBed(bedName);
      return;
    }
    if (volume && !beds.has(bedName)) {
      const source = context.createBufferSource();
      const bus = context.createGain();
      bus.gain.value = 0;
      source.buffer = clips.get(bedName);
      source.loop = true;
      source.connect(bus).connect(context.destination);
      source.start();
      beds.set(bedName, { source, bus });
    }
    for (const [name, bed] of beds) {
      if (name === bedName && volume) {
        clearTimeout(bed.timer);
        bed.timer = null;
        fadeTo(bed.bus.gain, volume, .085);
      } else if (!bed.timer) {
        fadeTo(bed.bus.gain, 0, .050);
        bed.timer = setTimeout(() => stopBed(name), 350);
      }
    }
  }

  function silence() {
    cancelPending();
    for (const name of beds.keys()) stopBed(name);
    for (const voice of voices) voice.stop();
    voices.clear();
    lastStrike = -1;
  }

  function sync() {
    if (!unlocked || muted()) return;
    try {
      if (!context || context.state === 'closed') {
        if (context) silence();
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio || (!effectLevel() && !bedLevel())) return;
        const next = new Audio({ latencyHint: 'interactive' });
        effects = next.createGain();
        effects.gain.value = effectLevel();
        effects.connect(next.destination);
        context = next;
      }
      if (context.state !== 'running') context.resume()?.catch(() => {});
      mix();
    } catch {
      // Sound must never prevent a legal move, even in restricted WebViews.
    }
  }

  function unlock() {
    unlocked = true;
    if (context?.state !== 'running') sync();
  }

  function play(name, when, strength, speed, pan) {
    if (voices.size >= 12) {
      const oldest = voices.values().next().value;
      oldest.stop();
      voices.delete(oldest);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    const panner = context.createStereoPanner?.();
    source.buffer = tap(name);
    source.playbackRate.value = speed;
    gain.gain.value = strength;
    source.connect(gain);
    if (panner) {
      panner.pan.value = pan;
      gain.connect(panner).connect(effects);
    } else gain.connect(effects);
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    voices.add(source);
    source.start(when);
  }

  function stone(r = 4, c = 4, size = 9, captures = 0) {
    if (muted()) return;
    if (prefs.haptics) {
      try { navigator.vibrate?.(captures ? [11, 26, 8] : 8); } catch {}
    }
    if (!effectLevel() || !context || context.state === 'closed') return;
    const center = (size - 1) / 2;
    const distance = Math.hypot(r - center, c - center) / (center * Math.SQRT2);
    const pan = (c / center - 1) * .22;
    const speed = .96 + distance * .15 + Math.random() * .028;
    const now = context.currentTime;
    lastStrike = now;
    play(Array.isArray(bodies[prefs.theme]) ? prefs.theme : 'kaya', now, .57 - .08 * distance, speed, pan);
    // A pickup is not another full-strength landing. Even a large capture
    // makes only a short, bounded clatter in the bowl.
    const count = Math.min(5, captures);
    for (let i = 0; i < count; i++) {
      play('bowl', now + .075 + i * .037 + Math.random() * .010,
        .20 - i * .025, .88 + Math.random() * .26, .22);
    }
  }

  function cue(name) {
    if (muted() || !context || context.state === 'closed' || !effectLevel() ||
        !['correct','complete','undo','pass','retry'].includes(name)) return;
    const now = context.currentTime;
    const positive = name === 'correct' || name === 'complete';
    play(name, positive ? Math.max(now, lastStrike + .155) : now,
      name === 'complete' ? .25 : .18, .98 + Math.random() * .04, 0);
  }

  function background() {
    if (!context) return;
    silence();
    if (context.state === 'running') context.suspend()?.catch(() => {});
  }
  document.addEventListener('visibilitychange', () => muted() ? background() : sync());
  window.addEventListener('pagehide', () => { away = true; background(); });
  window.addEventListener('pageshow', () => { away = false; sync(); });

  return { stone, cue, sync, unlock };
}
