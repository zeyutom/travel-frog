// =========================================================================
// 旅行青蛙 MVP · 核心逻辑
// -------------------------------------------------------------------------
// 设计要点：
//   1. 所有状态集中在 state，JSON 可序列化，便于 localStorage 存档
//   2. 游戏循环每秒 tick 一次，真正的"时间"由 Date.now() 算
//      -> 关闭浏览器也能离线结算（三叶草生长、青蛙回家、剧情推进、访客）
//   3. 副本（STORIES）按 beats 进度触发；beat 可带 alt 分支（护身符/帐篷/重游）
//   4. 图鉴记录去过的地点、遇到的朋友、收到的纪念品
//   5. 访客系统：青蛙在外时偶有 NPC 来串门送礼
// =========================================================================

const SAVE_KEY = 'travel-frog-save-v3';

// ---------- 初始状态 ----------
const defaultState = () => ({
  clovers: 10,
  lastTick: Date.now(),
  field: { grown: 3, lastGrowAt: Date.now() },
  inventory: { food: {}, charm: {}, tent: {} },
  packed:    { food: null, charm: null, tent: null },
  frog: {
    name: '呱呱',
    status: 'home',                 // 'home' | 'preparing' | 'away'
    leaveAt: null,
    returnAt: null,
    currentStoryId: null,
    beatsShown: 0,
    tripCtx: null,                  // { charm, tent, revisit }
  },
  postcards: [],
  codex: {
    visited:    {},
    companions: {},
    souvenirs:  {},
  },
  visitor: null,                    // { id, arrivedAt, leavesAt, gift, greeted }
  lastVisitorCheckAt: Date.now(),
  ui: { activePanel: null, codexTab: 'places' },
});

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultState();
    const loaded = JSON.parse(raw);
    const base = defaultState();
    return {
      ...base, ...loaded,
      frog:      { ...base.frog,      ...(loaded.frog      || {}) },
      field:     { ...base.field,     ...(loaded.field     || {}) },
      codex:     { ...base.codex,     ...(loaded.codex     || {}) },
      ui:        { ...base.ui,        ...(loaded.ui        || {}) },
      inventory: { ...base.inventory, ...(loaded.inventory || {}) },
      packed:    { ...base.packed,    ...(loaded.packed    || {}) },
    };
  } catch (e) {
    console.warn('存档读取失败，使用默认状态', e);
    return defaultState();
  }
}
function save() { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }

// ---------- 工具 ----------
const rand       = (a, b) => a + Math.random() * (b - a);
const randInt    = (a, b) => Math.floor(rand(a, b + 1));
const pick       = (arr)  => arr[Math.floor(Math.random() * arr.length)];
const itemById   = (id)   => SHOP_ITEMS.find(i => i.id === id);
const storyById  = (id)   => STORIES.find(s => s.id === id);

function pickWeighted(list) {
  const total = list.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const x of list) { r -= x.weight; if (r < 0) return x; }
  return list[list.length - 1];
}

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 1800);
}

function fmtRemain(ms) {
  if (ms <= 0) return '马上';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m} 分 ${r} 秒` : `${m} 分`;
}

// =========================================================================
//  SVG 角色 & 场景
// =========================================================================
// 家场景背景：远山 + 小屋 + 草地（压在青蛙身后）
function homeBgSVG() {
  return `
    <svg class="home-bg" viewBox="0 0 400 500" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
      <!-- 远山 -->
      <path d="M 0 300 Q 80 240 160 280 T 320 270 T 400 290 L 400 500 L 0 500 Z"
            fill="#c8d9a8" opacity="0.6"/>
      <!-- 近山 -->
      <path d="M 0 340 Q 100 290 200 320 T 400 330 L 400 500 L 0 500 Z"
            fill="#b3c98d" opacity="0.8"/>
      <!-- 草地 -->
      <rect x="0" y="400" width="400" height="100" fill="#a3c078"/>
      <!-- 小屋 -->
      <g transform="translate(280, 330)">
        <rect x="0" y="30" width="60" height="45" fill="#efe0c3"/>
        <polygon points="-6,30 30,0 66,30" fill="#c97d6b"/>
        <rect x="22" y="52" width="14" height="23" fill="#7b5a3d"/>
        <rect x="6" y="40" width="10" height="10" fill="#cbe0f0" opacity="0.7"/>
        <rect x="44" y="40" width="10" height="10" fill="#cbe0f0" opacity="0.7"/>
      </g>
      <!-- 树 -->
      <g transform="translate(60, 340)">
        <rect x="6" y="35" width="6" height="30" fill="#7a5a3d"/>
        <circle cx="9" cy="30" r="22" fill="#7cae5f"/>
        <circle cx="22" cy="35" r="16" fill="#7cae5f"/>
      </g>
      <!-- 蒲公英/小花点缀 -->
      <circle cx="120" cy="440" r="3" fill="#fff8b8"/>
      <circle cx="150" cy="460" r="3" fill="#fff8b8"/>
      <circle cx="200" cy="445" r="3" fill="#fff8b8"/>
      <circle cx="250" cy="465" r="3" fill="#fff8b8"/>
      <circle cx="360" cy="455" r="3" fill="#fff8b8"/>
    </svg>`;
}

// 基础青蛙（闭眼打坐版本）。参数 bag=true 会叠一个背包 emoji
function frogSVG({ eyesClosed = true } = {}) {
  const eyes = eyesClosed
    ? `<path d="M 78 70 Q 90 62 102 70" stroke="#2f3e2a" stroke-width="3" fill="none" stroke-linecap="round"/>
       <path d="M 138 70 Q 150 62 162 70" stroke="#2f3e2a" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<circle cx="90" cy="70" r="8" fill="#ffffff"/>
       <circle cx="150" cy="70" r="8" fill="#ffffff"/>
       <circle cx="92" cy="72" r="4" fill="#1a2618"/>
       <circle cx="152" cy="72" r="4" fill="#1a2618"/>`;
  return `
    <svg class="frog-svg" viewBox="0 0 240 220" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="120" cy="210" rx="80" ry="8" fill="#2f3e2a" opacity="0.12"/>
      <ellipse cx="55" cy="180" rx="32" ry="18" fill="#6a9e4a" transform="rotate(-15 55 180)"/>
      <ellipse cx="185" cy="180" rx="32" ry="18" fill="#6a9e4a" transform="rotate(15 185 180)"/>
      <ellipse cx="40" cy="192" rx="14" ry="8" fill="#e8f0d6"/>
      <ellipse cx="200" cy="192" rx="14" ry="8" fill="#e8f0d6"/>
      <path d="M 50 155 C 45 115 60 85 85 75 Q 120 65 155 75 C 180 85 195 115 190 155 C 190 190 155 195 120 195 C 85 195 50 190 50 155 Z"
            fill="#7cae5f"/>
      <ellipse cx="120" cy="160" rx="50" ry="33" fill="#e8f0d6"/>
      <ellipse cx="70" cy="145" rx="20" ry="13" fill="#7cae5f" transform="rotate(-10 70 145)"/>
      <ellipse cx="170" cy="145" rx="20" ry="13" fill="#7cae5f" transform="rotate(10 170 145)"/>
      <circle cx="100" cy="158" r="10" fill="#7cae5f"/>
      <circle cx="140" cy="158" r="10" fill="#7cae5f"/>
      <ellipse cx="90" cy="70" rx="25" ry="28" fill="#7cae5f"/>
      <ellipse cx="150" cy="70" rx="25" ry="28" fill="#7cae5f"/>
      ${eyes}
      <path d="M 110 110 Q 120 118 130 110" stroke="#2f3e2a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <circle cx="60" cy="105" r="8" fill="#e68994" opacity="0.4"/>
      <circle cx="180" cy="105" r="8" fill="#e68994" opacity="0.4"/>
    </svg>`;
}

// 外出：蒲团 + 飘落的信
function cushionSVG() {
  return `
    <svg class="cushion-svg" viewBox="0 0 240 140" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="120" cy="125" rx="100" ry="8" fill="#2f3e2a" opacity="0.1"/>
      <ellipse cx="120" cy="95" rx="88" ry="28" fill="#c97d6b"/>
      <ellipse cx="120" cy="88" rx="80" ry="22" fill="#e0947f"/>
      <ellipse cx="120" cy="82" rx="50" ry="14" fill="#edac98" opacity="0.7"/>
      <circle cx="120" cy="82" r="5" fill="#b26654"/>
    </svg>`;
}

// =========================================================================
//  主循环
// =========================================================================
function tick() {
  const now = Date.now();

  // 1) 庭院三叶草自然生长（循环补上累积时间）
  while (
    state.field.grown < CLOVER_MAX_IN_FIELD &&
    now - state.field.lastGrowAt >= CLOVER_GROW_INTERVAL
  ) {
    state.field.grown++;
    state.field.lastGrowAt += CLOVER_GROW_INTERVAL;
  }

  // 2) 青蛙状态推进
  const f = state.frog;
  if (f.status === 'preparing' && now >= f.leaveAt) departOnTrip();
  if (f.status === 'away') {
    checkStoryBeats();
    if (now >= f.returnAt) returnHome();
  }

  // 3) 访客系统
  tickVisitor(now);

  state.lastTick = now;
  render();
}

// =========================================================================
//  出行 · 剧情推进 · 回家
// =========================================================================
function tryStartTrip() {
  if (state.frog.status !== 'home') { toast('青蛙还没回来呢'); return; }
  if (!state.packed.food) { toast('至少要带一份便当'); return; }

  const foodItem = itemById(state.packed.food);
  const tentItem = state.packed.tent  ? itemById(state.packed.tent)  : null;
  const hasCharm = !!state.packed.charm;

  const foodTier = foodItem.tier;
  const tentTier = tentItem ? tentItem.tier : 0;

  let tripMs = TRIP_DURATION[foodTier] * 1000;
  tripMs *= (1 + tentTier * 0.4);
  tripMs *= rand(0.85, 1.15);

  const pool  = STORIES.filter(s => s.tier === foodTier);
  const story = pick(pool);

  // 剧情分支上下文
  const tripCtx = {
    charm:   hasCharm,
    tent:    tentTier,
    revisit: (state.codex.visited[story.id] || 0) > 0,
  };

  const prepMs = rand(PREP_MIN, PREP_MAX);
  const now = Date.now();

  state.frog = {
    ...state.frog,
    status: 'preparing',
    leaveAt: now + prepMs,
    returnAt: now + prepMs + tripMs,
    currentStoryId: story.id,
    beatsShown: 0,
    tripCtx,
  };

  // 消耗行囊物品
  ['food', 'charm', 'tent'].forEach(k => {
    const id = state.packed[k]; if (!id) return;
    state.inventory[k][id]--;
    if (state.inventory[k][id] <= 0) delete state.inventory[k][id];
    state.packed[k] = null;
  });

  save(); render();
  toast('青蛙开始收拾行李…');
}

function departOnTrip() {
  const f = state.frog;
  const story = storyById(f.currentStoryId);
  if (!story) { f.status = 'home'; save(); return; }

  f.status = 'away';
  state.postcards.unshift({
    id: `${Date.now()}-start`,
    place: story.name, pic: story.pic,
    msg: `出发了 · ${story.intro}`,
    at: Date.now(), unread: true, storyId: story.id, kind: 'start',
  });
  Sound.play('depart');
  save();
}

// 从 beat 里挑出合适的分支版本
function selectBeatVariant(beat, ctx) {
  const alt = beat.alt || {};
  if (ctx?.revisit && alt.revisit) return { ...beat, ...alt.revisit };
  if (ctx?.tent >= 2 && alt.tent2) return { ...beat, ...alt.tent2 };
  if (ctx?.tent >= 1 && alt.tent)  return { ...beat, ...alt.tent };
  if (ctx?.charm && alt.charm)     return { ...beat, ...alt.charm };
  return beat;
}

function checkStoryBeats() {
  const f = state.frog;
  if (!f.currentStoryId) return;
  const story = storyById(f.currentStoryId);
  if (!story) return;

  const tripLen  = f.returnAt - f.leaveAt;
  const progress = Math.min(1, (Date.now() - f.leaveAt) / tripLen);

  while (f.beatsShown < story.beats.length && progress >= story.beats[f.beatsShown].at) {
    postBeat(story, story.beats[f.beatsShown], f.tripCtx);
    f.beatsShown++;
  }
}

function postBeat(story, rawBeat, ctx) {
  const beat = selectBeatVariant(rawBeat, ctx);
  state.postcards.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    place: story.name,
    pic: beat.pic || story.pic,
    msg: beat.text,
    at: Date.now(), unread: true,
    storyId: story.id, kind: 'beat',
  });
  if (beat.companion && !state.codex.companions[beat.companion]) {
    state.codex.companions[beat.companion] = Date.now();
    const c = COMPANIONS[beat.companion];
    if (c) toast(`认识了 ${c.icon} ${c.name}`);
  }
  Sound.play('postcard');
  save();
}

function returnHome() {
  const f = state.frog;
  const story = storyById(f.currentStoryId);

  if (story) {
    while (f.beatsShown < story.beats.length) {
      postBeat(story, story.beats[f.beatsShown], f.tripCtx);
      f.beatsShown++;
    }
  }

  const gifts = [];
  if (story) {
    gifts.push(story.souvenir);
    state.codex.visited[story.id] = (state.codex.visited[story.id] || 0) + 1;
  }

  // 护身符加成
  if (f.tripCtx?.charm) {
    const extra = 1 + (Math.random() > 0.55 ? 1 : 0);
    for (let i = 0; i < extra; i++) gifts.push(pick(BONUS_SOUVENIRS));
  }

  let total = 0;
  gifts.forEach(g => {
    state.clovers += g.value;
    total += g.value;
    const rec = state.codex.souvenirs[g.name] || { icon: g.icon, value: g.value, count: 0 };
    rec.count++;
    state.codex.souvenirs[g.name] = rec;
  });

  state.postcards.unshift({
    id: `${Date.now()}-home`,
    place: story ? `从「${story.name}」归来` : '回家了',
    pic: '🏠',
    msg: `青蛙回来了！带回 ${gifts.map(g => g.icon + g.name).join('、')}，换成 🍀 ${total}。`,
    at: Date.now(), unread: true,
    storyId: story?.id, kind: 'return',
  });

  f.status = 'home';
  f.leaveAt = f.returnAt = null;
  f.currentStoryId = null;
  f.beatsShown = 0;
  f.tripCtx = null;

  Sound.play('return');
  save();
  toast('青蛙回家啦 🎉');
}

// =========================================================================
//  访客系统
// =========================================================================
function tickVisitor(now) {
  // 访客到期自动离开
  if (state.visitor && !state.visitor.greeted && now >= state.visitor.leavesAt) {
    state.visitor = null;
    save();
  }
  // 多久没检查就判一次概率
  if (now - state.lastVisitorCheckAt >= VISITOR_CHECK_INTERVAL) {
    state.lastVisitorCheckAt = now;
    if (!state.visitor && Math.random() < VISITOR_CHANCE) {
      spawnVisitor(now);
    }
  }
}

function spawnVisitor(now) {
  const ids = Object.keys(COMPANIONS);
  const id  = pick(ids);
  const giftTpl = pickWeighted(VISITOR_GIFTS);

  let gift;
  if (giftTpl.type === 'clovers') {
    gift = { type: 'clovers', amount: randInt(giftTpl.min, giftTpl.max) };
  } else if (giftTpl.type === 'souvenir') {
    const s = pick(BONUS_SOUVENIRS);
    gift = { type: 'souvenir', ...s };
  } else if (giftTpl.type === 'item') {
    const itemId = pick(giftTpl.pool);
    gift = { type: 'item', itemId };
  }

  state.visitor = {
    id,
    arrivedAt: now,
    leavesAt: now + rand(VISITOR_STAY_MIN, VISITOR_STAY_MAX),
    gift,
    greeted: false,
  };
  Sound.play('visitor');
  save();
}

function greetVisitor() {
  const v = state.visitor;
  if (!v || v.greeted) return;
  const c = COMPANIONS[v.id];
  const g = v.gift;

  let giftText = '';
  if (g.type === 'clovers') {
    state.clovers += g.amount;
    giftText = `🍀 ×${g.amount}`;
  } else if (g.type === 'souvenir') {
    state.clovers += g.value;
    const rec = state.codex.souvenirs[g.name] || { icon: g.icon, value: g.value, count: 0 };
    rec.count++;
    state.codex.souvenirs[g.name] = rec;
    giftText = `${g.icon} ${g.name}（换成 🍀 ${g.value}）`;
  } else if (g.type === 'item') {
    const it = itemById(g.itemId);
    state.inventory[it.type][g.itemId] = (state.inventory[it.type][g.itemId] || 0) + 1;
    giftText = `${it.icon} ${it.name} ×1`;
  }

  // 首次见面就进图鉴
  if (!state.codex.companions[v.id]) {
    state.codex.companions[v.id] = Date.now();
  }

  state.postcards.unshift({
    id: `${Date.now()}-visit`,
    place: `${c.name} 来串门了`,
    pic: c.icon,
    msg: `${c.name} 路过我们家，放下了 ${giftText}。`,
    at: Date.now(), unread: true, kind: 'visit',
  });

  state.visitor = null;
  save(); render();
  toast(`${c.icon} ${c.name} 送了 ${giftText}`);
}

// =========================================================================
//  玩家操作
// =========================================================================
function collectClover(n = 1) {
  n = Math.min(n, state.field.grown);
  if (n <= 0) return;
  state.field.grown -= n;
  state.clovers += n;
  Sound.play('collect');
  save(); render();
}

function buyItem(id) {
  const item = itemById(id); if (!item) return;
  if (state.clovers < item.price) return toast('三叶草不够');
  state.clovers -= item.price;
  state.inventory[item.type][id] = (state.inventory[item.type][id] || 0) + 1;
  Sound.play('buy');
  save(); render();
  toast(`买到 ${item.name}`);
}

function packItem(id) {
  const item = itemById(id); if (!item) return;
  if (state.frog.status !== 'home') return toast('青蛙不在，不能收拾行李');
  if (!state.inventory[item.type][id]) return toast('仓库里没有');
  if (state.packed[item.type]) unpackItem(state.packed[item.type]);
  state.packed[item.type] = id;
  save(); render();
}

function unpackItem(id) {
  const item = itemById(id); if (!item) return;
  if (state.packed[item.type] !== id) return;
  state.packed[item.type] = null;
  save(); render();
}

function resetAll() {
  if (!confirm('确定要删掉存档、重新开始吗？')) return;
  localStorage.removeItem(SAVE_KEY);
  state = defaultState();
  save(); render();
}

function copyShareLink() {
  // 走 wechat-share.js：在微信里提示点右上角菜单，其他地方复制链接
  if (window.WeChatShare) WeChatShare.triggerShare(toast);
  else {
    const url = window.location.href;
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('链接已复制'));
    else prompt('复制这个链接分享给朋友：', url);
  }
}

function toggleMute() {
  const muted = Sound.toggleMute();
  toast(muted ? '已静音 🔇' : '已开声音 🔊');
  render();
}

// =========================================================================
//  渲染
// =========================================================================
function render() {
  document.getElementById('clovers').textContent = state.clovers;
  renderScene();
  renderVisitor();
  renderMuteBtn();
  if (state.ui.activePanel) renderPanel(state.ui.activePanel);
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.panel === state.ui.activePanel);
  });
}

function renderMuteBtn() {
  let btn = document.getElementById('mute-btn');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'mute-btn';
    btn.className = 'mute-btn';
    btn.addEventListener('click', toggleMute);
    document.getElementById('app').appendChild(btn);
  }
  btn.textContent = Sound.isMuted() ? '🔇' : '🔊';
}

function renderScene() {
  const scene = document.getElementById('scene');
  const f = state.frog;
  const now = Date.now();

  if (f.status === 'home') {
    const nextIn = CLOVER_GROW_INTERVAL - (now - state.field.lastGrowAt);
    scene.innerHTML = `
      ${homeBgSVG()}
      <div class="scene-home">
        <div class="frog-wrap">${frogSVG()}</div>
        <div class="subtitle">${f.name} 正在家里发呆…<br/>给它收拾行囊让它出门吧。</div>
        <div class="cloverField">
          ${Array.from({ length: CLOVER_MAX_IN_FIELD }).map((_, i) =>
            `<div class="cloverSpot ${i < state.field.grown ? '' : 'empty'}" data-i="${i}">🍀</div>`
          ).join('')}
        </div>
        ${state.field.grown > 0
          ? `<button class="collect-btn" id="collect-all">全部收取（${state.field.grown}）</button>`
          : `<div class="subtitle" style="margin-top:10px;font-size:12px;">下一株：${fmtRemain(nextIn)}</div>`
        }
      </div>`;
    scene.querySelectorAll('.cloverSpot').forEach(el => {
      el.addEventListener('click', () => collectClover(1));
    });
    const btn = document.getElementById('collect-all');
    if (btn) btn.addEventListener('click', () => collectClover(state.field.grown));
  } else if (f.status === 'preparing') {
    const s = storyById(f.currentStoryId);
    scene.innerHTML = `
      ${homeBgSVG()}
      <div class="scene-home">
        <div class="frog-wrap">
          ${frogSVG({ eyesClosed: false })}
          <span class="frog-backpack">🎒</span>
        </div>
        <div class="subtitle">${f.name} 正在收拾行李…</div>
        ${s ? `<div class="story-chip">目的地 · ${s.pic} ${s.name}</div>` : ''}
        <div class="countdown">出发倒计时 ${fmtRemain(f.leaveAt - now)}</div>
      </div>`;
  } else {
    const s = storyById(f.currentStoryId);
    scene.innerHTML = `
      ${homeBgSVG()}
      <div class="scene-away">
        <div class="frog-wrap" style="position:relative;">
          ${cushionSVG()}
          <div class="letters">
            <span>✉️</span><span>📮</span><span>${s?.pic || '🌿'}</span>
          </div>
        </div>
        <div class="subtitle">${f.name} 去了 <b>${s?.name || '远方'}</b>。<br/>${s?.intro || ''}</div>
        <div class="countdown">预计 ${fmtRemain(f.returnAt - now)} 后回家</div>
      </div>`;
  }

  // 环境变化时重新挂粒子
  if (window.Ambient) Ambient.start();
}

function renderVisitor() {
  const layer = document.getElementById('visitor-layer');
  if (!state.visitor) { layer.innerHTML = ''; return; }

  const v = state.visitor;
  const c = COMPANIONS[v.id]; if (!c) return;
  const leftMs = v.leavesAt - Date.now();

  layer.innerHTML = `
    <div class="visitor-bubble" id="visitor-click">
      <div class="v-icon">${c.icon}</div>
      <div class="v-text">
        <b>${c.name} 来串门</b>
        点一下打招呼，接个礼物吧！
        <div class="v-left">还待 ${fmtRemain(leftMs)}</div>
      </div>
    </div>`;
  document.getElementById('visitor-click').addEventListener('click', greetVisitor);
}

// ---------- 面板 ----------
function openPanel(name) {
  state.ui.activePanel = name;
  document.getElementById('panel').hidden = false;
  document.getElementById('panel-title').textContent = {
    shop: '🏪 商店', pack: '🎒 行囊',
    postcards: '📮 旅行日记', codex: '📚 图鉴', settings: '⚙️ 设置',
  }[name] || '';
  renderPanel(name);
  render();
}
function closePanel() {
  state.ui.activePanel = null;
  document.getElementById('panel').hidden = true;
  render();
}

function renderPanel(name) {
  const body = document.getElementById('panel-body');
  if (name === 'shop')      body.innerHTML = viewShop();
  if (name === 'pack')      body.innerHTML = viewPack();
  if (name === 'postcards') body.innerHTML = viewPostcards();
  if (name === 'codex')     body.innerHTML = viewCodex();
  if (name === 'settings')  body.innerHTML = viewSettings();
  bindPanelActions();
}

function viewShop() {
  return `<div class="list">
    ${SHOP_ITEMS.map(it => `
      <div class="item">
        <div class="icon">${it.icon}</div>
        <div class="info">
          <div class="name">${it.name}
            <span class="tag">${it.type === 'food' ? '便当' : it.type === 'charm' ? '护身符' : '帐篷'}</span>
            <span class="tag">T${it.tier}</span>
          </div>
          <div class="desc">${it.desc}</div>
        </div>
        <button data-action="buy" data-id="${it.id}" ${state.clovers < it.price ? 'disabled' : ''}>🍀 ${it.price}</button>
      </div>
    `).join('')}
  </div>`;
}

function viewPack() {
  if (state.frog.status !== 'home') {
    return `<div class="empty-hint">青蛙不在家，没法整理行囊。</div>`;
  }
  const slot = (type, label) => {
    const id = state.packed[type];
    const it = id ? itemById(id) : null;
    return `
      <div class="item">
        <div class="icon">${it ? it.icon : '➕'}</div>
        <div class="info">
          <div class="name">${label}</div>
          <div class="desc">${it ? it.name : '尚未装入'}</div>
        </div>
        ${it ? `<button class="secondary" data-action="unpack" data-id="${id}">取出</button>` : ''}
      </div>`;
  };
  const invList = (type, emptyText) => {
    const entries = Object.entries(state.inventory[type]);
    if (!entries.length) return `<div class="empty-hint" style="padding:12px 0;font-size:12px;">${emptyText}</div>`;
    return entries.map(([id, n]) => {
      const it = itemById(id);
      const packed = state.packed[type] === id;
      return `
        <div class="item">
          <div class="icon">${it.icon}</div>
          <div class="info">
            <div class="name">${it.name} <span class="tag">×${n}</span></div>
            <div class="desc">${it.desc}</div>
          </div>
          <button data-action="pack" data-id="${id}" ${packed ? 'disabled' : ''}>${packed ? '已装入' : '装入'}</button>
        </div>`;
    }).join('');
  };

  const canGo = !!state.packed.food;
  return `
    <h3 style="margin:6px 0 8px;font-size:14px;color:var(--ink-soft);">行囊（必须带便当）</h3>
    <div class="list">${slot('food','便当')}${slot('charm','护身符')}${slot('tent','帐篷')}</div>
    <div class="btn-row"><button data-action="depart" ${canGo ? '' : 'disabled'}>让青蛙出门 🚶</button></div>
    <h3 style="margin:22px 0 8px;font-size:14px;color:var(--ink-soft);">仓库 · 便当</h3>
    <div class="list">${invList('food',  '还没买过便当，去商店看看～')}</div>
    <h3 style="margin:16px 0 8px;font-size:14px;color:var(--ink-soft);">仓库 · 护身符</h3>
    <div class="list">${invList('charm', '还没买过护身符。')}</div>
    <h3 style="margin:16px 0 8px;font-size:14px;color:var(--ink-soft);">仓库 · 帐篷</h3>
    <div class="list">${invList('tent',  '还没买过帐篷。')}</div>
  `;
}

function viewPostcards() {
  const share = `
    <div class="share-bar">
      <div style="flex:1;">觉得好玩？把链接发给微信好友，一起养一只青蛙吧。</div>
      <button data-action="share">分享</button>
    </div>`;
  if (!state.postcards.length) {
    return share + `<div class="empty-hint">还没收到明信片。<br/>让青蛙带着便当出门吧～</div>`;
  }
  const cards = state.postcards.map(p => {
    const klass = p.kind === 'return' ? 'postcard return'
                 : p.kind === 'start' ? 'postcard start'
                 : 'postcard';
    return `
      <div class="${klass}">
        <span class="loc">${p.pic} ${p.place}</span>
        <span class="time">${new Date(p.at).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
        <div class="msg">${p.msg}</div>
      </div>`;
  }).join('');
  return share + cards;
}

function viewCodex() {
  const tab = state.ui.codexTab || 'places';
  const totalPlaces   = STORIES.length;
  const visitedCount  = Object.keys(state.codex.visited).length;
  const companionIds  = Object.keys(COMPANIONS);
  const totalFriends  = companionIds.length;
  const metCount      = Object.keys(state.codex.companions).length;
  const souvenirCount = Object.keys(state.codex.souvenirs).length;

  const tabsBar = `
    <div class="tabs-inline">
      <button class="inline-tab ${tab==='places'   ?'active':''}" data-codex="places">地点 ${visitedCount}/${totalPlaces}</button>
      <button class="inline-tab ${tab==='friends'  ?'active':''}" data-codex="friends">朋友 ${metCount}/${totalFriends}</button>
      <button class="inline-tab ${tab==='souvenirs'?'active':''}" data-codex="souvenirs">纪念品 ${souvenirCount}</button>
    </div>`;

  let body = '';
  if (tab === 'places') {
    body = STORIES.map(s => {
      const count = state.codex.visited[s.id] || 0;
      const unlocked = count > 0;
      return `
        <div class="item ${unlocked ? '' : 'locked'}">
          <div class="icon">${unlocked ? s.pic : '❓'}</div>
          <div class="info">
            <div class="name">${unlocked ? s.name : '未知地点'}
              ${unlocked ? `<span class="tag">去过 ${count} 次</span>` : `<span class="tag">T${s.tier}</span>`}
            </div>
            <div class="desc">${unlocked ? s.intro : '带上对应档位的便当，让青蛙去发现这里。'}</div>
          </div>
        </div>`;
    }).join('');
  } else if (tab === 'friends') {
    body = companionIds.map(id => {
      const c = COMPANIONS[id];
      const met = !!state.codex.companions[id];
      return `
        <div class="item ${met ? '' : 'locked'}">
          <div class="icon">${met ? c.icon : '❓'}</div>
          <div class="info">
            <div class="name">${met ? c.name : '未知的朋友'}</div>
            <div class="desc">${met ? c.bio : '也许在某次旅途中会相遇。'}</div>
          </div>
        </div>`;
    }).join('');
  } else {
    const entries = Object.entries(state.codex.souvenirs);
    body = entries.length
      ? entries.sort((a, b) => b[1].value - a[1].value).map(([name, d]) => `
          <div class="item">
            <div class="icon">${d.icon}</div>
            <div class="info">
              <div class="name">${name} <span class="tag">×${d.count}</span></div>
              <div class="desc">每件价值 🍀 ${d.value}</div>
            </div>
          </div>`).join('')
      : `<div class="empty-hint">还没收到纪念品，等青蛙第一次回家吧。</div>`;
  }
  return tabsBar + `<div class="list">${body}</div>`;
}

function viewSettings() {
  return `
    <div class="list">
      <div class="item">
        <div class="icon">🔗</div>
        <div class="info">
          <div class="name">分享给微信朋友</div>
          <div class="desc">复制当前页面链接，粘贴到微信对话框。</div>
        </div>
        <button data-action="share">复制链接</button>
      </div>
      <div class="item">
        <div class="icon">💾</div>
        <div class="info">
          <div class="name">本地存档</div>
          <div class="desc">进度保存在浏览器本地，关页面也不会丢。清缓存才会。</div>
        </div>
      </div>
      <div class="item">
        <div class="icon">♻️</div>
        <div class="info">
          <div class="name">重置游戏</div>
          <div class="desc">清空所有进度，从头开始。</div>
        </div>
        <button class="danger" data-action="reset">重置</button>
      </div>
      <div class="item">
        <div class="icon">⏩</div>
        <div class="info">
          <div class="name">调试：加 100 🍀</div>
          <div class="desc">MVP 阶段方便测试，正式版删掉即可。</div>
        </div>
        <button data-action="debug-clover">加草</button>
      </div>
      <div class="item">
        <div class="icon">⏱️</div>
        <div class="info">
          <div class="name">调试：快进到青蛙回家</div>
          <div class="desc">仅当青蛙在路上时生效。</div>
        </div>
        <button data-action="debug-fastforward" ${state.frog.status === 'away' ? '' : 'disabled'}>快进</button>
      </div>
      <div class="item">
        <div class="icon">👥</div>
        <div class="info">
          <div class="name">调试：立刻叫一位访客</div>
          <div class="desc">测试访客系统用。</div>
        </div>
        <button data-action="debug-visitor">召唤</button>
      </div>
    </div>`;
}

function bindPanelActions() {
  document.querySelectorAll('#panel-body [data-action]').forEach(btn => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.action, id = btn.dataset.id;
      if (a === 'buy')          buyItem(id);
      if (a === 'pack')         packItem(id);
      if (a === 'unpack')       unpackItem(id);
      if (a === 'depart')       tryStartTrip();
      if (a === 'reset')        resetAll();
      if (a === 'share')        copyShareLink();
      if (a === 'debug-clover') { state.clovers += 100; save(); render(); toast('+100 🍀'); }
      if (a === 'debug-fastforward') {
        if (state.frog.status === 'away') {
          state.frog.returnAt = Date.now() + 500;
          save(); render();
        }
      }
      if (a === 'debug-visitor') {
        if (!state.visitor) { spawnVisitor(Date.now()); render(); toast('叫来一位访客'); }
        else toast('已经有访客了');
      }
    });
  });
  document.querySelectorAll('#panel-body [data-codex]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.ui.codexTab = btn.dataset.codex;
      renderPanel('codex');
    });
  });
}

// =========================================================================
//  启动
// =========================================================================
document.querySelectorAll('.tab').forEach(t => {
  t.addEventListener('click', () => {
    const name = t.dataset.panel;
    if (state.ui.activePanel === name) closePanel();
    else openPanel(name);
  });
});
document.getElementById('panel-close').addEventListener('click', closePanel);

// 环境（昼夜/季节）初始化
if (window.Ambient) Ambient.start();

// 微信分享 SDK（有公众号配置才生效）
if (window.WeChatShare) WeChatShare.initIfPossible();

// 页面重新打开做一次离线结算
tick();

setInterval(tick, 1000);
render();
