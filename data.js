// 游戏静态数据：商品、时长、生长参数
// 剧情/副本/NPC 在 stories.js 里

const SHOP_ITEMS = [
  // 便当（food）：决定出行档位、可触发的副本
  { id: 'rice_ball',  type: 'food',  name: '白饭团',   icon: '🍙', price: 8,   tier: 1, desc: '基础便当，可去附近的地方。' },
  { id: 'bean_bread', type: 'food',  name: '黄豆面包', icon: '🥐', price: 25,  tier: 2, desc: '营养均衡，能去中距离的小镇。' },
  { id: 'muffin',     type: 'food',  name: '蜂蜜松饼', icon: '🧁', price: 60,  tier: 3, desc: '顶级甜点，可以去很远的地方。' },
  // 护身符（charm）：回家时额外带小纪念品
  { id: 'bell',       type: 'charm', name: '黄铜铃铛', icon: '🔔', price: 45,  tier: 1, desc: '保平安，回家多带一件小纪念品。' },
  { id: 'lucky_charm',type: 'charm', name: '四叶草符', icon: '🍀', price: 120, tier: 2, desc: '好运加倍，可能带回更多或更稀有的东西。' },
  // 帐篷（tent）：影响旅途时长（停留更久 = 剧情更慢展开）
  { id: 'simple_tent',type: 'tent',  name: '简易帐篷', icon: '⛺', price: 35,  tier: 1, desc: '延长停留时间 40%。' },
  { id: 'nice_tent',  type: 'tent',  name: '舒适帐篷', icon: '🏕️', price: 90,  tier: 2, desc: '延长停留时间 80%。' },
];

// 护身符额外奖励池：回家时随机掉落的小纪念品
const BONUS_SOUVENIRS = [
  { name: '小石子',    icon: '🪨', value: 3  },
  { name: '四叶草',    icon: '🍀', value: 8  },
  { name: '羽毛',      icon: '🪶', value: 12 },
  { name: '贝壳碎片',  icon: '🐚', value: 15 },
  { name: '松果',      icon: '🌰', value: 10 },
  { name: '老照片',    icon: '📷', value: 20 },
];

// 基础出行时长（秒）。MVP 阶段调短方便测试；正式上线乘以 60 变成分钟
const TRIP_DURATION = {
  1: 60,    // 短程 1 分钟
  2: 180,   // 中程 3 分钟
  3: 360,   // 长程 6 分钟
};

// 三叶草自然生长：每 15 秒长 1 个，田里最多 6 个
const CLOVER_GROW_INTERVAL = 15 * 1000;
const CLOVER_MAX_IN_FIELD  = 6;

// 离开家去旅行前要等多久（收完行囊后青蛙准备时间）
const PREP_MIN = 20 * 1000;
const PREP_MAX = 60 * 1000;

// ---------- 访客系统 ----------
// 青蛙不在家时，偶尔会有 NPC 来串门送礼物
// 每 CHECK_INTERVAL 检查一次，VISIT_CHANCE 的概率会来一位
// 访客停留 STAY_MIN ~ STAY_MAX，点击接待后才能拿到礼物
const VISITOR_CHECK_INTERVAL = 90 * 1000;
const VISITOR_CHANCE         = 0.45;
const VISITOR_STAY_MIN       = 150 * 1000;
const VISITOR_STAY_MAX       = 300 * 1000;

// 访客礼物模板：权重越高越常见
const VISITOR_GIFTS = [
  { weight: 55, type: 'clovers', min: 5, max: 20 },     // 送三叶草
  { weight: 25, type: 'souvenir' },                      // 从 BONUS_SOUVENIRS 抽一件
  { weight: 15, type: 'item',     pool: ['rice_ball', 'bean_bread'] }, // 送基础便当
  { weight:  5, type: 'item',     pool: ['bell', 'simple_tent'] },     // 稀有：送道具
];
