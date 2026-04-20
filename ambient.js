// =========================================================================
// 环境系统 · 根据真实时间计算昼夜 + 季节
// -------------------------------------------------------------------------
// 给 #app 挂上 tod-XXX / season-XXX 两个 class，CSS 会自动换天空色、
// 前景装饰（花瓣 / 落叶 / 雪 / 萤火）。JS 只管贴 class 和撒粒子。
// =========================================================================

const Ambient = (() => {
  function compute() {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMonth() + 1;   // 1~12

    let tod;
    if (h >= 5  && h < 10) tod = 'morning';
    else if (h >= 10 && h < 16) tod = 'day';
    else if (h >= 16 && h < 19) tod = 'dusk';
    else                        tod = 'night';

    let season;
    if      (m >= 3  && m <=  5) season = 'spring';
    else if (m >= 6  && m <=  8) season = 'summer';
    else if (m >= 9  && m <= 11) season = 'autumn';
    else                         season = 'winter';

    return { tod, season };
  }

  // 每个季节用什么 emoji 做飘落粒子
  const PARTICLE = {
    spring: '🌸',
    summer: '✨',  // 萤火
    autumn: '🍂',
    winter: '❄️',
  };

  let appliedKey = '';
  let particleTimer = null;

  function apply() {
    const { tod, season } = compute();
    const key = `${tod}-${season}`;
    if (key === appliedKey) return;
    appliedKey = key;

    const app = document.getElementById('app');
    if (!app) return;
    app.className = app.className
      .replace(/\btod-\w+\b/g, '')
      .replace(/\bseason-\w+\b/g, '')
      .trim();
    app.classList.add(`tod-${tod}`, `season-${season}`);

    // 重置粒子
    setupParticles(season, tod);
  }

  function setupParticles(season, tod) {
    let layer = document.getElementById('particle-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'particle-layer';
      layer.className = 'particle-layer';
      const scene = document.getElementById('scene');
      if (scene) scene.appendChild(layer);
    }
    layer.innerHTML = '';

    // 夜晚的夏天：萤火虫更多更亮；冬天白天也飘雪；其他季节适度
    const emoji = PARTICLE[season];
    const count = (season === 'summer' && tod === 'night') ? 10
                : (season === 'winter') ? 12
                : 7;

    for (let i = 0; i < count; i++) {
      const s = document.createElement('span');
      s.textContent = emoji;
      s.style.left = `${Math.random() * 100}%`;
      s.style.animationDuration = `${8 + Math.random() * 6}s`;
      s.style.animationDelay    = `${-Math.random() * 10}s`;
      s.style.fontSize          = `${12 + Math.random() * 10}px`;
      s.style.opacity           = `${0.4 + Math.random() * 0.4}`;
      layer.appendChild(s);
    }
  }

  function start() {
    apply();
    // 每 5 分钟检查一次（时段切换时自动更新）
    clearInterval(particleTimer);
    particleTimer = setInterval(apply, 5 * 60 * 1000);
  }

  return { start, current: compute };
})();
