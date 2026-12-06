/**
 * 寄信地图（下三分之一横带）
 * - 灰度城市图，只铺页面底部
 * - 随机路线：以水平为主，带起伏的贝塞尔（像手绘那样上下拐）
 * - 中途随机童话地名
 * - 刘看山从冰屋走到收信处，配内心气泡
 */
(function () {
  const BUBBLES = [
    '今天风怎么这么大',
    '这封信得赶在天黑前送到',
    '这条路我走过八百遍了',
    '雪化了一半，鞋都湿了',
    '饲养员说别走太快，信封会皱',
    '刚才那个路口好像走错了',
    '不知道他这会儿在干嘛',
    '把信塞进邮筒就算送到了吧',
    '冰屋那边又漏风了，回头再补',
    '快点快点，别让人等',
  ];

  const PLACES = [
    '雪松坡', '听风桥', '冻湖口', '玻璃山道', '打盹巷', '小灯街',
    '九曲桥', '雾凇林', '铃铛广场', '糖纸胡同', '旧钟楼', '狐尾弯',
    '冷杉渡', '雪兔坡', '邮筒巷', '白桦路口', '星子桥', '棉花坡',
  ];

  const NS = 'http://www.w3.org/2000/svg';
  let layer = null;
  let svg = null;
  let pathEl = null;
  let fox = null;
  let bubble = null;
  let animating = false;
  let bubbleTimer = null;

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const rand = (a, b) => a + Math.random() * (b - a);

  /** 底部横带里的灰度城市 */
  function buildMap(w, h) {
    const g = document.createElementNS(NS, 'g');

    // 河
    const river = document.createElementNS(NS, 'path');
    const ry = h * rand(0.2, 0.35);
    river.setAttribute('d', `M -20 ${ry} C ${w * 0.35} ${ry - h * 0.25}, ${w * 0.6} ${ry + h * 0.3}, ${w + 20} ${ry + h * 0.05}`);
    river.setAttribute('class', 'map-river');
    g.appendChild(river);

    // 主干道
    const hLines = 3;
    for (let i = 1; i < hLines; i++) {
      const y = (h / hLines) * i + rand(-4, 4);
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M 0 ${y} L ${w} ${y + rand(-3, 3)}`);
      p.setAttribute('class', 'map-road');
      g.appendChild(p);
    }
    const vLines = Math.round(w / 150);
    for (let i = 1; i < vLines; i++) {
      const x = (w / vLines) * i + rand(-8, 8);
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M ${x} 0 L ${x + rand(-6, 6)} ${h}`);
      p.setAttribute('class', 'map-road map-road-thin');
      g.appendChild(p);
    }

    // 街区
    const cellW = w / vLines;
    const cellH = h / hLines;
    for (let cx = 0; cx < vLines; cx++) {
      for (let cy = 0; cy < hLines; cy++) {
        if (Math.random() < 0.3) continue;
        const pad = rand(5, 11);
        const bx = cx * cellW + pad;
        const by = cy * cellH + pad;
        const bw = cellW - pad * 2 - rand(0, 14);
        const bh = cellH - pad * 2 - rand(0, 12);
        if (bw < 10 || bh < 8) continue;
        const r = document.createElementNS(NS, 'rect');
        r.setAttribute('x', bx.toFixed(1));
        r.setAttribute('y', by.toFixed(1));
        r.setAttribute('width', bw.toFixed(1));
        r.setAttribute('height', bh.toFixed(1));
        r.setAttribute('rx', '1.5');
        r.setAttribute('class', Math.random() < 0.3 ? 'map-block map-block-dark' : 'map-block');
        g.appendChild(r);
      }
    }

    // 公园
    const pcx = w * rand(0.15, 0.85);
    const pcy = h * rand(0.3, 0.75);
    const R = rand(34, 62);
    const pts = [];
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 7) {
      const rr = R * rand(0.75, 1.15);
      pts.push(`${(pcx + Math.cos(a) * rr * 1.7).toFixed(1)},${(pcy + Math.sin(a) * rr).toFixed(1)}`);
    }
    const park = document.createElementNS(NS, 'polygon');
    park.setAttribute('points', pts.join(' '));
    park.setAttribute('class', 'map-park');
    g.appendChild(park);

    return g;
  }

  /** 路线：水平为主 + 上下起伏（手绘感） */
  function buildRoute(w, h) {
    const startX = w * 0.215;
    const endX = w * 0.955;
    const baseY = h * rand(0.5, 0.6);
    const amp = h * rand(0.16, 0.24);

    const steps = 4; // 4 段起伏
    let d = `M ${startX} ${baseY}`;
    let px = startX;
    let py = baseY;
    const nodes = [];

    for (let i = 1; i <= steps; i++) {
      const nx = startX + ((endX - startX) / steps) * i + rand(-w * 0.02, w * 0.02);
      const dir = i % 2 === 0 ? 1 : -1;
      const ny = clamp(baseY + dir * amp * rand(0.55, 1), h * 0.34, h * 0.9);

      const c1x = px + (nx - px) * rand(0.3, 0.45);
      const c1y = py + (ny - py) * 0.15;
      const c2x = nx - (nx - px) * rand(0.2, 0.4);
      const c2y = ny - (ny - py) * 0.15;

      d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${nx.toFixed(1)} ${ny.toFixed(1)}`;
      nodes.push({ x: nx, y: ny });
      px = nx;
      py = ny;
    }

    return { d, startX, startY: baseY, endX, endY: py, nodes };
  }

  function ensureLayer() {
    if (layer) return;
    layer = document.getElementById('mapLayer');
    if (!layer) return;

    const w = layer.clientWidth || window.innerWidth;
    const h = layer.clientHeight || Math.round(window.innerHeight / 3);

    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'map-svg');
    svg.appendChild(buildMap(w, h));

    const route = buildRoute(w, h);

    const base = document.createElementNS(NS, 'path');
    base.setAttribute('d', route.d);
    base.setAttribute('class', 'map-route-base');
    svg.appendChild(base);

    pathEl = document.createElementNS(NS, 'path');
    pathEl.setAttribute('d', route.d);
    pathEl.setAttribute('class', 'map-route');
    svg.appendChild(pathEl);

    layer.appendChild(svg);

    // 上层：冰屋、地名、狐狸、气泡
    let top = document.getElementById('foxLayer');
    if (!top) {
      top = document.createElement('div');
      top.id = 'foxLayer';
      document.body.appendChild(top);
    }

    const layerBox = layer.getBoundingClientRect();
    const toScreen = (p) => ({ x: layerBox.left + p.x, y: layerBox.top + p.y });

    // 冰屋（起点）
    const s0 = toScreen({ x: route.startX, y: route.startY });
    const igloo = document.createElement('img');
    igloo.src = '/img/igloo.png';
    igloo.className = 'map-igloo';
    igloo.style.left = s0.x + 'px';
    igloo.style.top = s0.y + 'px';
    top.appendChild(igloo);

    // 地名：路线节点附近随机挑
    const names = PLACES.slice().sort(() => Math.random() - 0.5).slice(0, 4);
    route.nodes.forEach((n, i) => {
      const sc = toScreen(n);
      const el = document.createElement('div');
      el.className = 'map-place';
      el.style.left = sc.x + 'px';
      el.style.top = sc.y + (i % 2 ? 16 : -26) + 'px';
      el.innerHTML = '<b>' + names[i] + '</b>';
      top.appendChild(el);
    });

    // 终点
    const se = toScreen({ x: route.endX, y: route.endY });
    const pin = document.createElement('div');
    pin.className = 'map-pin to';
    pin.style.left = se.x + 'px';
    pin.style.top = se.y + 'px';
    pin.innerHTML = '<i></i><span>寄到</span>';
    top.appendChild(pin);

    // 狐狸
    fox = document.createElement('img');
    fox.src = '/img/kanshan.png';
    fox.alt = '刘看山';
    fox.className = 'map-fox';
    fox.style.opacity = '0';
    top.appendChild(fox);

    updateDensity();
  }

  function updateDensity() {
    if (!layer) return;
    const n = document.querySelectorAll('.card').length + document.querySelectorAll('.lt-item').length;
    const op = clamp(0.86 - n * 0.035, 0.42, 0.86);
    layer.style.setProperty('--map-opacity', op.toFixed(2));
  }

  function placeFox(progress) {
    if (!pathEl || !fox) return;
    const len = pathEl.getTotalLength();
    const p = pathEl.getPointAtLength(len * clamp(progress, 0, 1));
    const box = layer.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const sx = (p.x / vb.width) * box.width;
    const sy = (p.y / vb.height) * box.height;
    fox.style.left = box.left + sx + 'px';
    fox.style.top = box.top + sy + 'px';
  }

  function showBubble(text) {
    if (!bubble) return;
    bubble.textContent = text;
    bubble.classList.add('on');
    clearTimeout(bubble._t);
    bubble._t = setTimeout(() => bubble.classList.remove('on'), 3200);
  }

  function startSend(duration = 45000) {
    ensureLayer();
    if (!pathEl || !layer) return;

    if (!bubble) {
      bubble = document.createElement('div');
      bubble.className = 'map-bubble';
      layer.appendChild(bubble); // 放在地图层里，永远在文字下面
    }

    animating = true;
    layer.classList.add('sending');

    const len = pathEl.getTotalLength();
    pathEl.style.strokeDasharray = len + ' ' + len;
    pathEl.style.strokeDashoffset = len;
    void pathEl.getBoundingClientRect();
    pathEl.style.transition = 'stroke-dashoffset ' + Math.round(duration * 0.9) + 'ms linear';
    pathEl.style.strokeDashoffset = '0';

    fox.style.opacity = '1';

    const t0 = performance.now();
    const tick = () => {
      const p = clamp((performance.now() - t0) / duration, 0, 1);
      placeFox(p);

      if (bubble) {
        const b = fox.getBoundingClientRect();
        bubble.style.left = b.left + b.width / 2 + 'px';
        bubble.style.top = b.top - 2 + 'px';
      }

      if (p < 1 && animating) requestAnimationFrame(tick);
      else if (animating) { animating = false; showBubble('送到了'); }
    };
    requestAnimationFrame(tick);

    let i = 0;
    clearInterval(bubbleTimer);
    showBubble(BUBBLES[0]);
    bubbleTimer = setInterval(() => {
      if (!animating) { clearInterval(bubbleTimer); return; }
      i = (i + 1) % BUBBLES.length;
      showBubble(BUBBLES[i]);
    }, 4200);
  }

  function resetSend() {
    if (!layer) return;
    animating = false;
    layer.classList.remove('sending');
    if (fox) fox.style.opacity = '0';
    if (bubble) bubble.classList.remove('on');
    clearInterval(bubbleTimer);
    if (pathEl) {
      const len = pathEl.getTotalLength();
      pathEl.style.transition = 'none';
      pathEl.style.strokeDasharray = len + ' ' + len;
      pathEl.style.strokeDashoffset = len;
    }
  }

  window.startSendAnimation = startSend;
  window.resetSendAnimation = resetSend;

  document.addEventListener('DOMContentLoaded', () => {
    ensureLayer();
    if (pathEl) {
      const len = pathEl.getTotalLength();
      pathEl.style.strokeDasharray = len + ' ' + len;
      pathEl.style.strokeDashoffset = len;
    }
  });
})();
