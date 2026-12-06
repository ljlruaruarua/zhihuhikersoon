/**
 * 一封信的路 · 线条风格路线生成
 * 同一个 letterId 每次生成同一条路（种子固定），但不同信走不同的路。
 */

const PLACES = [
  { name: '雪松岭', note: '风把雪吹成一道一道的' },
  { name: '雾渡', note: '摆渡的人不说话' },
  { name: '铜铃桥', note: '过桥时铃会响一声' },
  { name: '苔溪驿', note: '驿站的灯常年亮着' },
  { name: '风谷', note: '信在这里要压一块石头' },
  { name: '萤火湾', note: '夜里水面自己会亮' },
  { name: '落松坡', note: '松针厚得踩不出声' },
  { name: '石楠原', note: '一整天看不到一个人' },
  { name: '松针渡口', note: '船底铺着干草' },
  { name: '长明渡', note: '灯是给过路的人留的' },
  { name: '碎冰滩', note: '踩上去像踩碎玻璃' },
  { name: '归雀桥', note: '黄昏时雀都往回飞' },
  { name: '云杉谷', note: '谷底比山顶暖' },
  { name: '白桦沟', note: '树皮上是别人刻的字' },
  { name: '月牙泉', note: '水是甜的' },
  { name: '松鼠坡', note: '它们会翻你的包' },
  { name: '灰鹭洲', note: '鹭站着不动，像在等谁' },
  { name: '芦花荡', note: '进去就找不到方向' },
  { name: '冻土原', note: '底下还是硬的' },
  { name: '榛子渡', note: '渡口有只老狗' },
];

const ORIGIN = { name: '冰屋', note: '信从这儿出发' };
const DEST = { name: '你的窗台', note: '天亮之前会到' };

/** 确定性随机 */
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 生成一条路线：起点 + 4~6 个中间站 + 终点
 * 每站带 km、累计公里、以及到达它要用的小时数
 */
function buildRoute(seed) {
  const r = rng(seed * 2654435761);
  const pool = PLACES.slice();

  // 中途站数量：4 到 6，避免太简单或太复杂
  const n = 4 + Math.floor(r() * 3);

  const picks = [];
  for (let i = 0; i < n; i++) {
    const idx = Math.floor(r() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }

  const totalHours = 34 + r() * 12; // 34 ~ 46 小时
  const stops = [{ ...ORIGIN, km: 0, hours: 0 }];

  let accKm = 0;
  const legs = [];
  for (let i = 0; i < picks.length; i++) {
    const km = Math.round(28 + r() * 74);
    accKm += km;
    legs.push({ ...picks[i], km: accKm });
  }

  // 终点补齐
  accKm += Math.round(40 + r() * 90);
  legs.push({ ...DEST, km: accKm });

  // 时间按里程比例分配 —— 不然中间站会全挤在前几个小时
  for (const s of legs) {
    s.hours = (s.km / accKm) * totalHours;
    stops.push(s);
  }

  return {
    seed,
    totalKm: accKm,
    totalHours: Math.round(totalHours),
    stops,
  };
}

/**
 * 按时间算进度
 * @param route  buildRoute 的结果
 * @param startAt 启程时间（ISO 或 yyyy-mm-ddThh:mm）
 * @param now     Date
 */
function progressOf(route, startAt, now = new Date()) {
  if (!startAt) return { started: false, fraction: 0, stopIndex: 0, arrived: false };

  const start = new Date(startAt).getTime();
  const totalMs = route.totalHours * 3600 * 1000;
  const elapsed = now.getTime() - start;

  if (!Number.isFinite(start)) return { started: false, fraction: 0, stopIndex: 0, arrived: false };
  if (elapsed < 0) return { started: false, fraction: 0, stopIndex: 0, arrived: false, startAt };

  const fraction = Math.max(0, Math.min(1, elapsed / totalMs));
  const hoursNow = fraction * route.totalHours;

  let stopIndex = 0;
  for (let i = 0; i < route.stops.length; i++) {
    if (route.stops[i].hours <= hoursNow) stopIndex = i;
  }

  const remainHours = Math.max(0, route.totalHours - hoursNow);

  return {
    started: true,
    fraction,
    stopIndex,
    arrived: fraction >= 1,
    remainHours: Math.round(remainHours * 10) / 10,
    eta: new Date(start + totalMs).toISOString(),
  };
}

module.exports = { buildRoute, progressOf, PLACES };
