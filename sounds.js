// =========================================================================
// 音效系统 · Web Audio 合成（零音频文件）
// -------------------------------------------------------------------------
// 所有音效用 Web Audio API 的振荡器实时合成，免去打包 mp3/ogg 的麻烦
// 手机浏览器必须在"首次用户交互"后才能响 —— 第一次点击时激活 AudioContext
// =========================================================================

const Sound = (() => {
  let ctx = null;
  let muted = localStorage.getItem('tf-muted') === '1';
  let ready = false;

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  }

  // 单个合成音：正弦波 + 指数衰减
  function tone({ freq = 440, dur = 0.15, type = 'sine', vol = 0.2, when = 0 }) {
    if (muted || !ready) return;
    const c = ensureCtx(); if (!c) return;
    const t = c.currentTime + when;
    const osc = c.createOscillator();
    const g   = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // 预置音效
  const SFX = {
    click:    () => tone({ freq: 700, dur: 0.04, vol: 0.08, type: 'triangle' }),
    collect:  () => { tone({ freq: 900,  dur: 0.08, vol: 0.15, type: 'triangle' });
                      tone({ freq: 1400, dur: 0.12, vol: 0.12, type: 'triangle', when: 0.05 }); },
    buy:      () => { tone({ freq: 600,  dur: 0.08, vol: 0.14 });
                      tone({ freq: 900,  dur: 0.12, vol: 0.12, when: 0.08 }); },
    postcard: () => { tone({ freq: 660,  dur: 0.15, vol: 0.18, type: 'sine' });
                      tone({ freq: 990,  dur: 0.25, vol: 0.16, type: 'sine', when: 0.12 }); },
    depart:   () => [523, 659, 784].forEach((f, i) =>
                      tone({ freq: f, dur: 0.2, vol: 0.16, type: 'triangle', when: i * 0.12 })),
    return:   () => [523, 659, 784, 1047].forEach((f, i) =>
                      tone({ freq: f, dur: 0.22, vol: 0.18, type: 'sine', when: i * 0.13 })),
    visitor:  () => { tone({ freq: 880, dur: 0.14, vol: 0.16, type: 'sine' });
                      tone({ freq: 1100, dur: 0.16, vol: 0.14, type: 'sine', when: 0.15 }); },
  };

  // iOS / Android 必须在首次交互里 resume
  function unlock() {
    if (ready) return;
    const c = ensureCtx(); if (!c) return;
    if (c.state === 'suspended') c.resume();
    ready = true;
  }
  ['click', 'touchstart', 'keydown'].forEach(ev =>
    window.addEventListener(ev, unlock, { once: true, passive: true })
  );

  function toggleMute() {
    muted = !muted;
    localStorage.setItem('tf-muted', muted ? '1' : '0');
    return muted;
  }
  function isMuted() { return muted; }

  return { play: (name) => SFX[name] && SFX[name](), toggleMute, isMuted };
})();
