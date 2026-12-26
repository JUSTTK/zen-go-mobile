const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'www', 'audio.js'), 'utf8');

// A minimal Web Audio graph. The actual sample generation, timing decisions,
// envelope parameters and visibility handlers run without audio hardware.
function setup(options = {}) {
  const prefs = {
    theme: 'kaya', volume: 70, sound: true, haptics: true,
    ambient: false, ambience: 'wind', ambientVolume: 30
  };
  const contexts = [], sounds = [], buzz = [], tasks = new Set();
  const eventTarget = () => ({
    addEventListener(name, fn) { this[name] = fn; }
  });
  const document = eventTarget(), window = eventTarget();
  const node = () => ({
    connect(output) { return this.output = output; },
    disconnect() { this.output = null; }
  });
  class Context {
    constructor() {
      contexts.push(this);
      this.destination = node();
      this.currentTime = 1;
      this.sampleRate = 44100;
      this.state = 'running';
    }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {data, sampleRate, getChannelData: i => data[i]};
    }
    createBufferSource() {
      return Object.assign(node(), {
        playbackRate: {},
        start(time) { this.at = time; sounds.push(this); },
        stop() { this.stopped = true; this.onended?.(); }
      });
    }
    createStereoPanner() { return { ...node(), pan: {} }; }
    createGain() {
      return { ...node(), gain: {
        cancelScheduledValues() {},
        setTargetAtTime(value, time, fade) {
          assert.ok(fade > 0);
          this.value = value;
        }
      }};
    }
    suspend() { this.state = 'suspended'; }
    resume() { this.state = 'running'; }
  }
  if (!options.noAudio) window.AudioContext = Context;
  // Fixed seed keeps peak, noise and transient tests reproducible.
  let seed = 47;
  const math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const create = runInNewContext(source + '\ncreateGoAudio', {
    document, window, Math: math, navigator: { vibrate: v => buzz.push(v) },
    setTimeout(fn, delay) { const job = {fn,delay}; tasks.add(job); return job; },
    clearTimeout(job) { tasks.delete(job); }
  });
  function drain() {
    for (const job of tasks) { tasks.delete(job); job.fn(); }
  }
  return { prefs, audio: create(prefs), sounds, buzz, contexts, window, document, drain, tasks };
}

function rms(samples) {
  return Math.sqrt(samples.reduce((sum, x) => sum + x*x, 0) / samples.length);
}

test('仅在用户操作后创建音频，静音和缺少 Web Audio 时也可单独震动', () => {
  for (const noAudio of [true,false]) {
    const {prefs, audio, contexts, sounds, buzz} = setup({noAudio});
    audio.sync();
    assert.equal(contexts.length,0);
    prefs.sound = false;
    audio.unlock();
    audio.stone(4,4,9);
    assert.deepEqual(buzz,[8]);
    prefs.sound = true;
    prefs.haptics = false;
    audio.sync();
    audio.unlock();
    audio.stone(4,4,9);
    assert.equal(buzz.length,1);
    assert.equal(sounds.length,noAudio ? 0 : 1);
    assert.equal(contexts.length,noAudio ? 0 : 1);
  }
});

test('棋盘材质改变音色，落点影响声像，波形起止平滑且音量可调', () => {
  const {prefs, audio, sounds} = setup();
  audio.unlock();
  for (const theme of ['kaya','bamboo','walnut','paper']) {
    prefs.theme = theme;
    audio.stone(4,4,9);
    const clip = sounds.at(-1).buffer.data[0];
    assert.equal(Math.abs(clip[0]),0);
    assert.equal(Math.abs(clip.at(-1)),0);
    assert.ok(rms(clip.subarray(0,500)) > .1);
    assert.ok(rms(clip.subarray(-500)) < .002);
    assert.ok(clip.every(v => Math.abs(v) <= 1));
  }
  assert.equal(new Set(sounds.map(s => s.buffer.data[0].length)).size,4);
  prefs.theme = 'kaya';
  audio.stone(0,0,19);
  audio.stone(0,18,19);
  assert.equal(sounds[0].buffer,sounds[4].buffer);
  assert.ok(sounds[0].playbackRate.value < sounds[4].playbackRate.value);
  assert.ok(sounds[4].output.output.pan.value < 0 && sounds[5].output.output.pan.value > 0);
  const master = sounds[0].output.output.output;
  prefs.volume = 25;
  audio.sync();
  assert.equal(master.gain.value,.25);
  prefs.volume = 0;
  audio.sync();
  audio.cue('retry');
  audio.stone(0,0,9);
  assert.equal(sounds.length,6);
  assert.equal(master.gain.value,0);
});

test('提子声有先后顺序和数量上限，教学反馈避开落子瞬间，快速连点释放旧节点', () => {
  const {audio,sounds} = setup();
  audio.unlock();
  audio.stone(1,1,9,2);
  assert.equal(sounds.length,3);
  assert.ok(sounds[0].at < sounds[1].at && sounds[1].at < sounds[2].at);
  audio.cue('correct');
  assert.ok(sounds.at(-1).at > sounds[2].at);
  audio.stone(4,4,19,50);
  assert.equal(sounds.length,10);
  assert.ok(sounds.at(-1).at < 1.25);
  for (const name of ['undo','pass','complete','retry']) audio.cue(name);
  assert.equal(sounds.filter(s => !s.stopped).length,12);
  assert.equal(sounds[0].output,null);
  sounds.at(-1).onended();
  assert.equal(sounds.at(-1).output,null);
});

test('两种环境声按需分段加载，淡入淡出可中断，退到后台时暂停并清理', () => {
  const {prefs,audio,sounds,drain,tasks,document,window,contexts,buzz} = setup();
  prefs.ambient = true;
  audio.unlock();
  assert.equal(sounds.length,0);
  assert.equal(tasks.size,1);
  prefs.ambient = false;
  audio.sync();
  assert.equal(tasks.size,0);
  prefs.ambient = true;
  audio.sync();
  drain();
  const wind = sounds[0];
  assert.ok(wind.loop);
  assert.equal(wind.output.gain.value,.3);
  prefs.ambient = false;
  audio.sync();
  assert.equal(wind.output.gain.value,0);
  prefs.ambient = true;
  prefs.ambientVolume = 50;
  prefs.sound = false;
  audio.sync();
  drain();
  assert.equal(sounds.length,1);
  assert.equal(wind.output.gain.value,.5);
  prefs.ambience = 'rain';
  audio.sync();
  drain();
  assert.equal(sounds.length,2);
  assert.ok(wind.stopped);
  const rain = sounds[1];
  assert.notEqual(wind.buffer,rain.buffer);
  for (const bed of [wind,rain]) {
    assert.equal(bed.buffer.data.length,2);
    for (const channel of bed.buffer.data) {
      assert.ok(rms(channel) > .003 && rms(channel) < .05);
      assert.ok(channel.every(v => Math.abs(v) < .5));
      assert.ok(Math.abs(channel[0]-channel.at(-1)) < .075);
    }
  }
  document.hidden = true;
  document.visibilitychange();
  assert.ok(rain.stopped);
  assert.equal(contexts[0].state,'suspended');
  audio.stone(4,4,9);
  assert.equal(buzz.length,0);
  document.hidden = false;
  document.visibilitychange();
  assert.equal(contexts[0].state,'running');
  assert.equal(sounds[2].buffer,rain.buffer);
  window.pagehide();
  window.pageshow();
  assert.equal(contexts.length,1);
  assert.equal(sounds.filter(s => !s.stopped).length,1);
});
