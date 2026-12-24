// Working models for the explainer. Formulas and constants are copied from src/ (file named above each one).
{
  const $ = (id) => document.getElementById(id),
    clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b),
    mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a || 1e-9));
    return t * t * (3 - 2 * t);
  };
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches,
    WHITE = '#f3f8ff',
    PALE = '#a9c4e2',
    HOT = '#ff8a55',
    DEEP = '#04193a',
    CORAL = '#d9a7e0';
  const FONT = (n = 14, w = 600) => `${w} ${n}px "Schibsted Grotesk",system-ui,sans-serif`;

  // ---- sliders: value shown beside the label
  const num = (id) => +$(id).value,
    on = (id) => $(id).checked;
  const show = (e) => {
    const o = $(e.id + '-o');
    if (o) o.textContent = String(+(+e.value).toFixed(2)).replace('-', '−') + o.dataset.u;
  };
  addEventListener('input', (e) => {
    if (e.target.type === 'range') show(e.target);
  });
  document.querySelectorAll('.ctl input[type=range]').forEach(show);

  // ---- a canvas that redraws when resized, and animates only while on screen
  function stage(box, draw, { live = false } = {}) {
    const cv = $(box).querySelector('canvas'),
      g = cv.getContext('2d'),
      want = +cv.dataset.h;
    let W = 0,
      H = 0,
      seen = false,
      last = 0,
      queued = false;
    const paint = (dt) => {
      if (!W) return;
      const k = Math.min(devicePixelRatio || 1, 2);
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, W, H);
      draw(g, W, H, dt);
    };
    const size = () => {
      W = cv.clientWidth;
      H = cv.dataset.r
        ? Math.round(Math.min(want, W * cv.dataset.r + 14))
        : W < 520
          ? Math.round(want * 0.86)
          : want;
      const k = Math.min(devicePixelRatio || 1, 2);
      cv.style.height = H + 'px';
      cv.width = Math.round(W * k);
      cv.height = Math.round(H * k);
      paint(0);
    };
    const sizer = new ResizeObserver(() => {
      if (cv.clientWidth !== W) size();
    });
    sizer.observe(cv);
    size();
    const redraw = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        paint(0);
      });
    };
    $(box).addEventListener('input', redraw);
    document.fonts?.ready.then(redraw);
    if (live) {
      const tick = (n) => {
        if (!seen) return;
        paint(Math.min((n - last) / 1000, 0.1));
        last = n;
        requestAnimationFrame(tick);
      };
      const eye = new IntersectionObserver((es) => {
        const now = es[es.length - 1].isIntersecting;
        if (now && !seen) {
          seen = true;
          last = performance.now();
          if (!calm || live === 'always') requestAnimationFrame(tick);
        } else seen = now;
      });
      eye.observe(cv);
    }
    const at = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
    };
    return {
      cv,
      redraw,
      at,
      get W() {
        return W;
      },
      get H() {
        return H;
      },
    };
  }
  const text = (g, s, x, y, c = WHITE, a = 'left', n = 14, w = 600) => {
    g.font = FONT(n, w);
    g.fillStyle = c;
    g.textAlign = a;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };
  const line = (g, pts, c, w = 1, dash = []) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = c;
    g.lineWidth = w;
    g.setLineDash(dash);
    g.lineJoin = g.lineCap = 'round';
    g.stroke();
    g.setLineDash([]);
  };
  const disc = (g, x, y, r, c) => {
    g.beginPath();
    g.arc(x, y, Math.max(r, 0), 0, 7);
    g.fillStyle = c;
    g.fill();
  };
  const arrow = (g, x, y, dx, dy, c, w = 3) => {
    const L = Math.hypot(dx, dy);
    if (L < 6) return;
    const a = Math.atan2(dy, dx),
      X = x + dx,
      Y = y + dy,
      s = 6 + w;
    line(
      g,
      [
        [x, y],
        [X - Math.cos(a) * s * 0.7, Y - Math.sin(a) * s * 0.7],
      ],
      c,
      w,
    );
    g.beginPath();
    g.moveTo(X, Y);
    g.lineTo(X - s * Math.cos(a - 0.45), Y - s * Math.sin(a - 0.45));
    g.lineTo(X - s * Math.cos(a + 0.45), Y - s * Math.sin(a + 0.45));
    g.fillStyle = c;
    g.fill();
  };

  // ---- opening picture, peeled
  const PEEL = [
    [
      'depth',
      'Distance',
      'For each pixel, how far away is it? Near is white, far is black. This image has no light and no colour, yet focus blur, crevice shading and edge smoothing all depend on it.',
    ],
    [
      'normals',
      'Directions',
      'Which way does each surface face? Three numbers per pixel, shown here as red, green and blue. Look how much shape there already is.',
    ],
    [
      'clay',
      'Light and shadow',
      'Now switch the lamps on, with everything painted grey. If a scene does not convince in grey, colour will not save it.',
    ],
    [
      'flat',
      'Colour and flesh',
      'Every material gets its own colour, and light starts to seep through soft tissue.',
    ],
    [
      'nopost',
      'Water',
      'Ripples cross the sand, corals glow, and the water steals a little red with distance. Look closely: edges are jagged and everything is equally sharp.',
    ],
    [
      'final',
      'Finished',
      'Smooth edges, soft crevices, a lens that focuses, and a film-like response to light. This is what the page shows you, about 60 times a second on the Mac it was made on.',
    ],
  ];
  const peel = $('peel'),
    pic = peel.querySelector('.pic'),
    chips = peel.querySelector('.chips');
  pic.innerHTML = PEEL.map(
    ([k]) => `<img src="img/${k}.jpg" alt="" ${k === 'final' ? 'fetchpriority="high"' : ''}>`,
  ).join('');
  chips.innerHTML = PEEL.map(([, l]) => `<button type="button">${l}</button>`).join('');
  const setPeel = (i) => {
    [...pic.children].forEach((e, k) => e.classList.toggle('on', k === i));
    [...chips.children].forEach((e, k) => e.setAttribute('aria-pressed', k === i));
    $('peel-t').textContent = PEEL[i][2];
  };
  [...chips.children].forEach((b, i) => (b.onclick = () => setPeel(i)));
  setPeel(5);

  // ---- before and after pictures
  const EFFECTS = [
    [
      'Crevice shading',
      'ao-off',
      'ao-on',
      'A crop of the brain coral and the rock behind it. Look into the cracks and under the ledges.',
    ],
    [
      'Edge smoothing',
      'aa-off',
      'aa-on',
      'A small crop, enlarged. The stair-steps on the branches disappear.',
    ],
    [
      'Water haze',
      'noveil',
      'final',
      'Water removes red first. Rock and coral further back turn slightly cooler and paler.',
    ],
    ['Ripples', 'noripple', 'final', 'The light on the sand and rock loses its pattern.'],
    ['All camera effects', 'nopost', 'final', 'Focus, bleed, crevice shading and edge smoothing together.'],
  ];
  let cmpN = 0;
  for (const f of document.querySelectorAll('.cmp')) {
    const id = `cmp-${++cmpN}`,
      many = f.dataset.multi,
      build = (a, b, la, lb) => {
        const p = f.querySelector('.pic');
        p.innerHTML = `<img src="img/${b}.jpg" alt="${lb}" loading="lazy"><img class="top" src="img/${a}.jpg" alt="${la}" loading="lazy"><i></i><span>${la}</span><span>${lb}</span>`;
      };
    f.innerHTML = `${many ? '<div class="chips" role="group" aria-label="Effect"></div>' : ''}<div class="pic"${many ? ' style="margin-top:12px"' : ''}></div><input type="range" id="${id}" min="0" max="100" step="0.5" value="${f.dataset.x || 50}" aria-label="Move the dividing line">${many ? '<figcaption></figcaption>' : ''}`;
    const p = f.querySelector('.pic'),
      s = f.querySelector('input'),
      put = () => p.style.setProperty('--x', s.value + '%');
    s.addEventListener('input', put);
    put();
    let down = false;
    const drag = (e) => {
      const r = p.getBoundingClientRect();
      s.value = clamp((e.clientX - r.left) / r.width) * 100;
      s.dispatchEvent(new Event('input', { bubbles: true }));
    };
    p.addEventListener('pointerdown', (e) => {
      down = true;
      p.setPointerCapture(e.pointerId);
      drag(e);
      e.preventDefault();
    });
    p.addEventListener('pointermove', (e) => down && drag(e));
    for (const x of ['pointerup', 'pointercancel']) p.addEventListener(x, () => (down = false));
    if (!many) build(f.dataset.a, f.dataset.b, f.dataset.la, f.dataset.lb);
    else {
      const c = f.querySelector('.chips'),
        cap = f.querySelector('figcaption'),
        pick = (i) => {
          const [, a, b, t] = EFFECTS[i];
          build(a, b, 'Off', 'On');
          cap.textContent = t;
          [...c.children].forEach((q, k) => q.setAttribute('aria-pressed', k === i));
        };
      c.innerHTML = EFFECTS.map(([l]) => `<button type="button">${l}</button>`).join('');
      [...c.children].forEach((q, i) => (q.onclick = () => pick(i)));
      pick(0);
    }
  }

  // ---- one pixel's sum
  {
    let pick = [0.36, -0.36];
    const s = stage('d-pixel', (g, W, H) => {
      const N = num('px-res'),
        R = H * 0.44,
        cx = Math.min(W / 2, W - R - 20),
        cy = H / 2,
        q = (2 * R) / N,
        a = (num('px-ang') * Math.PI) / 180,
        u = (num('px-up') * Math.PI) / 180,
        L = [Math.sin(a) * Math.cos(u), Math.sin(u), Math.cos(a) * Math.cos(u)];
      const sum = (x, y) => {
        const z = Math.sqrt(1 - x * x - y * y),
          d = x * L[0] + y * L[1] + z * L[2],
          b = 0.12 + 0.88 * Math.max(d, 0);
        return {
          z,
          d,
          b,
          c: [226, 120, 92].map((v) => Math.round(255 * ((v / 255) ** 2.2 * b) ** (1 / 2.2))),
        };
      };
      const pi = Math.floor(((pick[0] + 1) / 2) * N),
        pj = Math.floor(((1 - pick[1]) / 2) * N);
      let hit = null;
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const x = ((i + 0.5) / N) * 2 - 1,
            y = 1 - ((j + 0.5) / N) * 2;
          if (x * x + y * y >= 1) continue;
          const k = sum(x, y);
          g.fillStyle = `rgb(${k.c})`;
          const X = cx - R + i * q,
            Y = cy - R + j * q,
            gap = q > 7 ? 1 : 0;
          g.fillRect(X, Y, q - gap + (gap ? 0 : 0.6), q - gap + (gap ? 0 : 0.6));
          if (i === pi && j === pj) hit = { x, y, X, Y, ...k };
        }
      const lx = cx + L[0] * R * 1.0,
        ly = cy - L[1] * R * 1.0;
      disc(g, lx, ly, 9, '#fff3c4');
      text(g, 'light', lx + (L[0] < 0 ? -15 : 15), ly, WHITE, L[0] < 0 ? 'right' : 'left');
      if (hit) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2.5;
        const m = Math.max(q, 8);
        g.strokeRect(hit.X + q / 2 - m / 2, hit.Y + q / 2 - m / 2, m, m);
        const f = (v) => v.toFixed(2).replace('-', '−');
        $('px-out').innerHTML =
          `Surface faces (${f(hit.x)}, ${f(hit.y)}, ${f(hit.z)}). Light comes from (${f(L[0])}, ${f(L[1])}, ${f(L[2])}).<br>Multiply in pairs and add: <b>${f(hit.d)}</b>. ${hit.d > 0 ? `So it gets ${Math.round(hit.b * 100)}% of full brightness.` : 'Below zero means it faces away, so only the 12% of light from all around is left.'}`;
      }
    });
    const go = (e) => {
      const [x, y] = s.at(e),
        R = s.H * 0.44,
        cx = Math.min(s.W / 2, s.W - R - 20),
        a = (x - cx) / R,
        b = -(y - s.H / 2) / R,
        l = Math.hypot(a, b),
        k = l > 0.94 ? 0.94 / l : 1;
      if (l > 1.25) return;
      pick = [a * k, b * k];
      s.redraw();
    };
    s.cv.style.cursor = 'crosshair';
    s.cv.addEventListener('pointerdown', go);
    s.cv.addEventListener('pointermove', (e) => e.buttons && go(e));
  }

  // ---- smoothstep
  stage('d-smooth', (g, W, H) => {
    const a = num('ss-a'),
      b = num('ss-b'),
      x0 = 46,
      x1 = W - 18,
      y0 = H - 66,
      y1 = 18,
      X = (v) => mix(x0, x1, v),
      Y = (v) => mix(y0, y1, v),
      f = (x) => (a === b ? +(x >= a) : smooth(a, b, x));
    line(
      g,
      [
        [x0, y1],
        [x0, y0],
        [x1, y0],
      ],
      '#6f93bd',
      1.5,
    );
    text(g, '1', x0 - 12, y1, PALE, 'right');
    text(g, '0', x0 - 12, y0, PALE, 'right');
    for (const [v, l] of [
      [a, 'a'],
      [b, 'b'],
    ]) {
      line(
        g,
        [
          [X(v), y0],
          [X(v), y1],
        ],
        '#6f93bd',
        1,
        [4, 5],
      );
      text(g, l, X(v) + 6, y1 + 6, PALE);
    }
    const p = [];
    for (let i = 0; i <= 240; i++) p.push([X(i / 240), Y(f(i / 240))]);
    line(g, p, HOT, 3.5);
    for (let i = 0; i < 120; i++) {
      const v = f(i / 119);
      g.fillStyle = `rgb(${mix(80, 163, v)},${mix(38, 240, v)},${mix(92, 205, v)})`;
      g.fillRect(mix(x0, x1, i / 120), H - 44, (x1 - x0) / 120 + 0.7, 26);
    }
    text(g, 'as a colour', x0, H - 8, PALE, 'left', 13);
  });

  // ---- caustics, src/render/water.ts (one slice)
  {
    let t = 2;
    const rnd = (() => {
        let s = 12345;
        return () => (s = (s * 16807) % 2147483647) / 2147483647;
      })(),
      N2 = 1.339,
      LAMP = 0.2;
    const WAVES = Array.from({ length: 22 }, (_, i) => {
      const len = i < 5 ? 0.13 + 0.16 * rnd() : 0.028 + 0.062 * rnd() ** 1.2,
        k = (2 * Math.PI) / len,
        a = rnd() * Math.PI * 2;
      return {
        kx: Math.cos(a) * k,
        w: Math.sqrt(9.81 * k + 7.2e-5 * k ** 3),
        p: rnd() * 6.283,
        slope: i < 5 ? 0.012 : 0.017 + 0.012 * rnd(),
        k,
      };
    });
    const surf = (x, r) => {
      let h = 0,
        s = 0;
      for (const w of WAVES) {
        const ph = x * w.kx - t * w.w * 0.75 + w.p;
        h += (Math.sin(ph) * w.slope) / w.k;
        s += (Math.cos(ph) * w.slope * w.kx) / w.k;
      }
      return [h * r, s * r];
    };
    const land = (x, slope, d) => {
      const L = Math.hypot(x, LAMP),
        ix = x / L,
        iy = -LAMP / L,
        m = Math.hypot(slope, 1),
        nx = -slope / m,
        ny = 1 / m,
        e = 1 / N2,
        c = -(ix * nx + iy * ny),
        k = Math.sqrt(1 - e * e * (1 - c * c)),
        rx = e * ix + (e * c - k) * nx,
        ry = e * iy + (e * c - k) * ny;
      return x + (rx / -ry) * d;
    };
    const s = stage(
      'd-caustic',
      (g, W, H, dt) => {
        if (on('ca-play')) t += dt;
        const r = num('ca-r'),
          d = num('ca-d'),
          wide = 0.5,
          S = W / wide,
          top = H * 0.3,
          sand = H - 74,
          V = (sand - top) / 0.5,
          X = (x) => W / 2 + x * S,
          bed = top + d * V;
        g.fillStyle = '#0b3a70';
        g.beginPath();
        g.moveTo(0, bed);
        const n = 260,
          sx = [];
        for (let i = 0; i <= n; i++) {
          const x = (i / n - 0.5) * wide;
          sx.push([x, ...surf(x, r)]);
          g.lineTo(X(x), top - sx[i][1] * S * 3);
        }
        g.lineTo(W, bed);
        g.fill();
        const lx = X(0),
          ly = 24;
        g.globalCompositeOperation = 'lighter';
        const M = 5000,
          bins = new Float32Array(Math.round(W / 3)),
          flat = new Float32Array(bins.length);
        for (let i = 0; i < M; i++) {
          const x = ((i + 0.5) / M - 0.5) * wide * 1.3,
            [h, sl] = surf(x, r),
            q = X(land(x, sl, d)),
            q0 = X(land(x, 0, d)),
            b = Math.floor(q / 3),
            b0 = Math.floor(q0 / 3);
          if (bins[b] !== undefined) bins[b]++;
          if (flat[b0] !== undefined) flat[b0]++;
          if (i % 25 === 12) {
            line(
              g,
              [
                [lx, ly],
                [X(x), top - h * S * 3],
              ],
              '#fff1c426',
              1,
            );
            line(
              g,
              [
                [X(x), top - h * S * 3],
                [q, bed],
              ],
              '#cfe8ff2c',
              1.3,
            );
          }
        }
        g.globalCompositeOperation = 'source-over';
        line(
          g,
          sx.map(([x, h]) => [X(x), top - h * S * 3]),
          '#cfe8ff',
          2,
        );
        for (let b = 0; b < bins.length; b++) {
          let a = 0,
            c = 0;
          for (let k = -1; k <= 1; k++) {
            a += bins[b + k] ?? bins[b];
            c += flat[b + k] ?? flat[b];
          }
          const v = Math.min((c ? a / c : 1) * 0.52, 1.25),
            e = (k) => Math.round(255 * clamp(k * v) ** 0.6);
          g.fillStyle = `rgb(${e(0.62)},${e(0.62)},${e(0.6)})`;
          g.fillRect(b * 3, bed, 3.5, H - bed);
        }
        g.fillStyle = '#fff3c4';
        g.fillRect(lx - 34, 10, 68, 12);
        text(g, 'lamp', lx + 44, 16);
        text(g, 'air', 14, top - 26, PALE);
        text(g, 'water', 14, top + 26, PALE);
        text(g, 'sand', 14, bed + 22, '#10233c', 'left', 15, 700);
      },
      { live: 'always' },
    );
    $('ca-play').checked = !calm;
  }

  // ---- looking through the pane, src/render/glass.ts
  {
    const N = 1.339,
      apparentDepth = (d, r, e) => {
        const n2 = N ** 2,
          k = n2 - 1;
        let t = r / (e + d / N);
        for (let i = 0; i < 3; i++) {
          const g = 1 / Math.sqrt(n2 + k * t * t);
          t -= (e * t + d * t * g - r) / (e + d * n2 * g ** 3);
        }
        return { t, z: d / Math.sqrt(n2 + k * t * t) };
      };
    const bloom = (g, x, y, c, ghost) => {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 6.283 + 0.3;
        ghost
          ? (g.beginPath(),
            g.arc(x + Math.cos(a) * 11, y + Math.sin(a) * 11, 6, 0, 7),
            (g.strokeStyle = c),
            (g.lineWidth = 1.6),
            g.setLineDash([3, 3]),
            g.stroke(),
            g.setLineDash([]))
          : disc(g, x + Math.cos(a) * 11, y + Math.sin(a) * 11, 6.5, c);
      }
      if (!ghost) disc(g, x, y, 8, c);
    };
    stage('d-glass', (g, W, H) => {
      const d = num('gl-d') / 100,
        r = num('gl-r') / 100,
        e = num('gl-e') / 100,
        S = Math.min((W - 110) / (e + d), (H - 120) / Math.max(r, 0.05), 1400),
        px = 40 + e * S,
        y0 = 46,
        X = (z) => px + z * S,
        Y = (v) => y0 + v * S,
        { t, z } = apparentDepth(d, r, e);
      g.fillStyle = '#0b3a70';
      g.fillRect(px, 0, W - px, H);
      g.fillStyle = '#8fd0d8';
      g.fillRect(px - 5, 0, 5, H);
      text(g, 'air', Math.max(px - 18, 34), H - 18, PALE, 'right');
      text(g, 'water', px + 12, H - 18, PALE);
      const hit = e * t;
      line(
        g,
        [
          [X(0), Y(hit)],
          [X(z), Y(r)],
        ],
        '#ffffffa0',
        1.6,
        [6, 6],
      );
      line(
        g,
        [
          [X(-e), Y(0)],
          [X(0), Y(hit)],
          [X(d), Y(r)],
        ],
        '#ffd9a0',
        3,
      );
      bloom(g, X(d), Y(r), CORAL);
      bloom(g, X(z), Y(r), '#ffffff', true);
      const under = Y(r) + 34,
        roomy = Math.abs(X(d) - X(z)) > 86;
      if (roomy) {
        text(g, 'seen here', X(z), under, WHITE, 'center');
        text(g, 'really here', X(d), under, CORAL, 'center');
      } else {
        text(g, 'seen here', X(z) + 4, under, WHITE, 'right');
        text(g, 'really here', Math.min(X(d) + 74, W - 8), under + 18, CORAL, 'right');
      }
      const ex = X(-e),
        ey = Y(0);
      g.beginPath();
      g.ellipse(ex, ey, 15, 9, 0, 0, 7);
      g.fillStyle = '#fff';
      g.fill();
      disc(g, ex + 4, ey, 6, '#23456e');
      disc(g, ex + 5, ey, 3, '#000');
      text(g, 'you', ex, ey - 22, WHITE, 'center');
      $('gl-out').innerHTML =
        `Really <b>${(d * 100).toFixed(0)} cm</b> behind the glass. It looks <b>${(z * 100).toFixed(1)} cm</b> behind, which is ${Math.round((1 - z / d) * 100)}% nearer.`;
    });
  }

  // ---- lamp and pigments, src/render/reef-light.ts and pigment() in living-material.ts
  {
    const RAW = {
      violet: [0.183, -0.177, 1.374],
      royal: [0.143, -0.176, 1.825],
      blue: [-0.154, 0.051, 1.307],
      cyan: [-0.3, 0.46, 0.66],
      white: [0.98, 1.0, 1.12],
      warm: [1.62, 0.92, 0.36],
    };
    const BANDS = {
      violet: [1, 0, 0, 0],
      royal: [0, 1, 0, 0],
      blue: [0, 0.85, 0.15, 0],
      cyan: [0, 0.3, 0.7, 0],
      white: [0.02, 0.22, 0.4, 0.36],
      warm: [0.01, 0.08, 0.35, 0.56],
    };
    const PIG = {
      Cyan: [
        [0.05, 0.85, 0.72],
        [0.6, 0.9, 0.1, 0],
      ],
      Green: [
        [0.04, 1.16, 0.4],
        [0.1, 0.4, 0.8, 0],
      ],
      Gold: [
        [0.62, 1.05, 0.05],
        [0.1, 0.3, 0.9, 0],
      ],
      Orange: [
        [1.8, 0.5, 0.02],
        [0.1, 0.15, 0.8, 0.1],
      ],
      Red: [
        [2.12, 0.22, 0.05],
        [0.1, 0.12, 0.8, 0.2],
      ],
    };
    const SET = [
      {
        violet: 0.04,
        royal: 0.18,
        blue: 0.34,
        cyan: 0.12,
        white: 0.72,
        warm: 0.03,
        level: 1,
        glow: 1,
        eye: [1, 1, 1],
      },
      {
        violet: 0.2,
        royal: 0.55,
        blue: 0.6,
        cyan: 0.1,
        white: 0.05,
        warm: 0,
        level: 0.75,
        glow: 3.2,
        eye: [1.9, 1.75, 0.62],
      },
      {
        violet: 0.01,
        royal: 0.09,
        blue: 0.12,
        cyan: 0.02,
        white: 0.014,
        warm: 0,
        level: 0.1,
        glow: 2.2,
        eye: [15, 14, 9],
      },
    ];
    const KEYS = Object.keys(RAW);
    let now = SET[1];
    const btn = [...$('lamp-set').children];
    const enc = (c, k) => `rgb(${c.map((v) => Math.round(255 * clamp(v * k) ** (1 / 2.2)))})`;
    const s = stage('d-lamp', (g, W, H) => {
      const m = Object.fromEntries(KEYS.map((k) => [k, num('lm-' + k)])),
        rgb = [0, 0, 0],
        band = [0, 0, 0, 0];
      for (const k of KEYS) {
        RAW[k].forEach((v, i) => (rgb[i] += v * m[k]));
        BANDS[k].forEach((v, i) => (band[i] += v * m[k]));
      }
      const low = Math.min(...rgb);
      if (low < 0) {
        const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2],
          q = y / (y - low);
        rgb.forEach((v, i) => (rgb[i] = y + (v - y) * q));
      }
      const skin = [0.2, 0.13, 0.09],
        names = Object.keys(PIG),
        col = W / 5,
        R = Math.min(col * 0.38, H * 0.23),
        cy = 30 + R,
        K = 2.6 * now.level;
      names.forEach((n, i) => {
        const [em, ex] = PIG[n],
          pull = ex.reduce((a, v, k) => a + v * band[k], 0) * 0.05 * 3 * now.glow,
          x = col * (i + 0.5),
          plain = skin.map((v, k) => v * Math.max(rgb[k], 0) * now.eye[k]),
          lit = plain.map((v, k) => v + em[k] * pull * now.eye[k]);
        g.save();
        g.beginPath();
        g.arc(x, cy, R, 0, 7);
        g.clip();
        g.fillStyle = enc(plain, K);
        g.fillRect(x - R, cy - R, R, 2 * R);
        g.fillStyle = enc(lit, K);
        g.fillRect(x, cy - R, R, 2 * R);
        g.restore();
        text(g, n, x, cy + R + 17, WHITE, 'center', W < 460 ? 13 : 14);
      });
      text(g, 'without pigment | with', col / 2 - R, 14, PALE, 'left', 13);
      const bx = 18,
        bw = W - 36,
        by = H - 40,
        tot = band.reduce((a, b) => a + b, 0) || 1;
      let x = bx;
      [
        ['violet', '#8c5bff'],
        ['blue', '#3f83ff'],
        ['cyan-green', '#35c8a4'],
        ['orange-red', '#ff8a4a'],
      ].forEach(([n, c], i) => {
        const w = (band[i] / tot) * bw;
        g.fillStyle = c;
        g.fillRect(x, by, w, 20);
        if (w > 82) text(g, n, x + 8, by + 10, '#04142b', 'left', 13, 700);
        x += w;
      });
      text(g, 'Energy in each band', bx, by - 13, PALE, 'left', 13);
      $('lamp-out').innerHTML =
        `This lamp on a white card: <span style="display:inline-block;width:54px;height:18px;vertical-align:-4px;border-radius:4px;border:1px solid #fff8;background:${enc(
          rgb.map((v) => Math.max(v, 0) / Math.max(...rgb, 1e-6)),
          1,
        )}"></span>`;
    });
    const mark = (i) => btn.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    mark(1);
    btn.forEach(
      (b, i) =>
        (b.onclick = () => {
          now = SET[i];
          for (const k of KEYS) {
            const e = $('lm-' + k);
            e.value = now[k];
            show(e);
          }
          mark(i);
          s.redraw();
        }),
    );
  }

  // ---- cup on a branch, src/coral/cups.ts
  stage('d-cup', (g, W, H) => {
    const a = num('cu-a'),
      c = num('cu-c'),
      s = num('cu-s'),
      fit = on('cu-on'),
      K = 0.5 / 1.9,
      SK = 0.15,
      S = Math.min(W / 6.4, H / 4.9),
      ox = W / 2,
      oy = H * 0.74,
      X = (v) => ox + v * S,
      Y = (v) => oy - v * S;
    const skin = [];
    for (let x = -W / 2 / S; x <= W / 2 / S + 0.05; x += 0.05)
      skin.push([X(x), Y(((a * x) / s + (c * x * x) / s / s) * s)]);
    g.beginPath();
    g.moveTo(0, H);
    skin.forEach((p) => g.lineTo(...p));
    g.lineTo(W, H);
    g.fillStyle = '#7d5a86';
    g.fill();
    const bend = (x, h) => {
      const h0 = -K * x * x,
        q = h - SK - h0,
        w = 1 - smooth(0, 0.5, q),
        hs = a * x + c * x * x;
      return [x * s, (fit ? h + w * (hs - h0) - SK : h - SK) * s, w];
    };
    const wall = (x, from, to) => Array.from({ length: 41 }, (_, i) => bend(x, mix(from, to, i / 40))),
      foot = (x) => SK - K * x * x;
    const out = [
      ...wall(-0.9, foot(0.9), 2.2),
      ...wall(-0.55, 2.2, 1.0),
      ...Array.from({ length: 21 }, (_, i) => bend(mix(-0.55, 0.55, i / 20), 1.0)),
      ...wall(0.55, 1.0, 2.2),
      ...wall(0.9, 2.2, foot(0.9)),
      ...Array.from({ length: 41 }, (_, i) => {
        const x = mix(0.9, -0.9, i / 40);
        return bend(x, foot(x));
      }),
    ];
    g.beginPath();
    out.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.closePath();
    g.fillStyle = '#cfe0b4';
    g.fill();
    for (let i = 0; i < out.length; i++) {
      const p = out[i],
        q = out[(i + 1) % out.length];
      line(
        g,
        [
          [X(p[0]), Y(p[1])],
          [X(q[0]), Y(q[1])],
        ],
        p[2] > 0.03 ? `rgba(255,120,60,${0.35 + 0.65 * p[2]})` : '#f3f8ff',
        p[2] > 0.03 ? 4 : 2,
      );
    }
    line(g, skin, '#d7a9e0', 2);
    text(g, 'coral skin', 14, H - 16, '#fff');
    text(g, 'cup, drawn about 3 times too tall', 14, 18, WHITE);
    line(
      g,
      [
        [W - 24 - S, 22],
        [W - 24, 22],
      ],
      WHITE,
      2,
    );
    text(g, '1 mm', W - 24 - S / 2, 38, WHITE, 'center', 13);
  });

  // ---- tentacles, src/coral/tentacle-motion.ts and src/life-flow.ts, flattened to x and y
  {
    const K = 14,
      DT = 1 / 60,
      FAN = 11,
      chains = [];
    let t = 0,
      rest = 0,
      mouse = null,
      quiet = 0;
    for (let c = 0; c < FAN; c++) {
      const u = (c / (FAN - 1)) * 2 - 1,
        L = 0.047 - 0.006 * u * u,
        r = [[u * 0.026, 0]];
      for (let i = 1; i < K; i++) {
        const s = i / (K - 1),
          a = Math.PI / 2 - u * (0.55 + 0.75 * s) - 0.25 * Math.sin(c * 2.4) * s,
          p = r[i - 1];
        r.push([p[0] + (Math.cos(a) * L) / (K - 1), p[1] + (Math.sin(a) * L) / (K - 1)]);
      }
      chains.push({
        r,
        now: r.map((p) => [...p]),
        old: r.map((p) => [...p]),
        tint: 0.5 + 0.5 * Math.sin(c * 5),
      });
    }
    const water = (x, y, t) => {
      const X = x * 38,
        sw = Math.sin(t * 2.1 + x * 5) * 0.055 + Math.sin(t * 1.27 + 1.3) * 0.035,
        a = Math.sin(X + t * 1.9 + Math.sin(t * 0.8) * 1.4),
        c = Math.sin(y * 31 + X * 0.6 - t * 2.3);
      return [(0.03 + sw + a * 0.022) * num('to-f'), c * 0.014 * num('to-f')];
    };
    const step = (ball) => {
      t += DT;
      const pull = num('to-s'),
        keep = on('to-len');
      for (const { r, now, old } of chains) {
        let prev = r[0],
          pr = r[0],
          hx = 0,
          hy = 0;
        for (let i = 1; i < K; i++) {
          const s = i / (K - 1),
            h = now[i],
            o = old[i],
            lx = r[i][0] - pr[0],
            ly = r[i][1] - pr[1],
            len = Math.hypot(lx, ly),
            vx = h[0] - o[0],
            vy = h[1] - o[1],
            w = water(h[0], h[1], t),
            k = 0.055 * (1.6 - s) * pull;
          let nx = h[0] + vx * 0.9 + (w[0] * DT - vx) * 0.16 + (prev[0] + lx - h[0]) * k,
            ny = h[1] + vy * 0.9 + (w[1] * DT - vy) * 0.16 + (prev[1] + ly - h[1]) * k;
          if (ball) {
            const dx = nx - ball[0],
              dy = ny - ball[1],
              q = Math.max(Math.hypot(dx, dy), 1e-5),
              reach = ball[2] + 0.0025;
            if (q < reach) {
              nx += (dx / q) * (reach - q) * 0.85;
              ny += (dy / q) * (reach - q) * 0.85;
            }
          }
          if (keep) {
            let dx = nx - prev[0],
              dy = ny - prev[1],
              q = Math.max(Math.hypot(dx, dy), 1e-6);
            dx /= q;
            dy /= q;
            if (i > 1) {
              const m = smooth(0.78, 0, dx * hx + dy * hy) * 1.4;
              dx += hx * m;
              dy += hy * m;
              q = Math.hypot(dx, dy) || 1;
              dx /= q;
              dy /= q;
            }
            hx = dx;
            hy = dy;
            nx = prev[0] + dx * len;
            ny = prev[1] + dy * len;
          }
          old[i] = h;
          now[i] = [nx, ny];
          prev = now[i];
          pr = r[i];
        }
      }
    };
    const fish = (g, x, y, r, face) => {
      g.save();
      g.translate(x, y);
      g.scale(face, 1);
      g.beginPath();
      g.moveTo(-r * 0.9, 0);
      g.lineTo(-r * 1.65, -r * 0.62);
      g.lineTo(-r * 1.65, r * 0.62);
      g.fillStyle = '#e2601a';
      g.fill();
      g.beginPath();
      g.ellipse(0, 0, r * 1.15, r * 0.8, 0, 0, 7);
      g.fillStyle = '#ff7e2a';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#fff';
      g.fillRect(r * 0.28, -r, r * 0.26, 2 * r);
      g.fillRect(-r * 0.45, -r, r * 0.26, 2 * r);
      g.restore();
      disc(g, r * 0.78, -r * 0.16, r * 0.13, '#111');
      g.restore();
    };
    let lastX = 0,
      face = 1;
    const s = stage(
      'd-torch',
      (g, W, H, dt) => {
        const S = Math.min(W / 0.125, H / 0.068),
          ox = W / 2,
          oy = H - 22,
          X = (x) => ox + x * S,
          Y = (y) => oy - y * S;
        rest += dt;
        quiet += dt;
        let ball =
          mouse && quiet < 4
            ? [(mouse[0] - ox) / S, (oy - mouse[1]) / S, 0.0075]
            : [Math.sin(t * 0.55) * 0.07, 0.034 + 0.008 * Math.sin(t * 1.1), 0.0075];
        let n = 0;
        while (rest >= DT && n++ < 8) {
          rest -= DT;
          step(ball);
        }
        if (n > 8) rest = 0;
        disc(g, X(0), oy + 34, S * 0.034, '#8b5b4a');
        for (const c of chains) {
          const P = c.now.map(([x, y]) => [X(x), Y(y)]),
            base = Math.max(S * 0.0034, 6);
          line(g, P, `rgb(${mix(170, 205, c.tint)},${mix(140, 172, c.tint)},${mix(168, 190, c.tint)})`, base);
          line(g, P.slice(-3), '#8fe0b8', base * 1.12);
          disc(g, ...P[K - 1], base * 0.68, '#a9f0cc');
        }
        const dx = ball[0] - lastX;
        if (Math.abs(dx) > 2e-5) face = dx > 0 ? 1 : -1;
        lastX = ball[0];
        fish(g, X(ball[0]), Y(ball[1]), ball[2] * S, face);
      },
      { live: 'always' },
    );
    const mv = (e) => {
      mouse = s.at(e);
      quiet = 0;
    };
    s.cv.addEventListener('pointermove', mv);
    s.cv.addEventListener('pointerdown', mv);
    s.cv.addEventListener('pointerleave', () => (mouse = null));
  }

  // ---- steering, steerTravel() and avoid() in src/fish/steering.ts, flattened to the plan view
  {
    const TL = 0.14,
      RAD = Math.PI / 180,
      DT = 1 / 60,
      wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)),
      unit = ([x, z]) => {
        const l = Math.hypot(x, z) || 1;
        return [x / l, z / l];
      },
      dot = (a, b) => a[0] * b[0] + a[1] * b[1],
      add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k];
    const ROCK = [
        [-0.2, -0.27, 0.085],
        [0.1, -0.25, 0.05],
        [0.32, -0.4, 0.06],
      ],
      WALLS = [
        [[1, 0], -0.6],
        [[-1, 0], -0.6],
        [[0, 1], -0.5],
        [[0, -1], 0],
      ],
      GOALS = [
        [0.46, -0.24],
        [-0.44, -0.36],
        [0.02, -0.4],
        [-0.44, -0.12],
        [0.44, -0.12],
      ];
    const f = {
      p: [-0.44, -0.24],
      yaw: 0,
      turning: 0,
      rate: 0,
      u: 0.3,
      acc: 0,
      bf: 0,
      br: 0,
      hover: false,
      phase: 0,
    };
    let goal = [0.46, -0.24],
      gi = 0,
      wait = 0,
      own = 0,
      rest = 0,
      tick = 0,
      wishYaw = 0,
      wishSpeed = 0,
      seen = [],
      want = [1, 0],
      bent = [1, 0];
    const near = (q) => {
      let d = 9,
        n = [0, 0];
      for (const [x, z, r] of ROCK) {
        const v = [q[0] - x, q[1] - z],
          l = Math.hypot(...v) - r;
        if (l < d) {
          d = l;
          n = unit(v);
        }
      }
      return { d: Math.min(d, 0.13), n };
    };
    const steer = () => {
      const d = [goal[0] - f.p[0], goal[1] - f.p[1]],
        far = Math.hypot(...d),
        hurry = on('st-hurry');
      f.hover = far < (f.hover ? 0.9 : 0.4) * TL;
      if (f.hover) {
        wishSpeed = 0;
        wishYaw = f.yaw;
        seen = [];
        return;
      }
      let v = unit(d),
        room = 1;
      want = v;
      const F = [Math.cos(f.yaw), -Math.sin(f.yaw)],
        reach = clamp(f.u * 0.5, 0.45, 2) * TL;
      seen = [];
      if (on('st-av'))
        for (const s of [0, 0.6, 1]) {
          const q = add(f.p, F, s * reach + (s ? 0.3 * TL : 0)),
            h = near(q),
            soft = 0.06 + 0.2 * TL,
            c = h.d - 0.2 * TL * 0.6,
            w = clamp(1 - c / soft);
          seen.push([q, w]);
          if (c < soft) {
            const into = Math.min(dot(v, h.n), 0);
            v = add(v, h.n, -into * w * 1.2 + w * w * 0.9);
            if (s) room = Math.min(room, clamp(c / soft + 0.25, 0.2, 1));
          }
          for (const [n, at] of WALLS) {
            const c2 = dot(q, n) - at - 0.06;
            if (c2 < 0.08) {
              const k = clamp(1 - c2 / 0.08, 0, 1.4),
                into = Math.min(dot(v, n), 0);
              v = add(v, n, -into * k + k * k * 0.7);
            }
          }
        }
      bent = unit(v);
      wishYaw = Math.atan2(-bent[1], bent[0]);
      const off = Math.abs(wrap(wishYaw - f.yaw));
      wishSpeed =
        Math.min(hurry ? 2.5 : 0.7, 0.25 + (far / TL) * (hurry ? 2.6 : 1.3)) *
        mix(1, 0.3, smooth(0.5, 2, off)) *
        room;
    };
    const move = () => {
      const hurry = on('st-hurry'),
        cap = (hurry ? 300 * 0.97 : 90 * mix(0.62, 0.95, smooth(0.1, 0.8, f.u))) * RAD,
        sm = hurry ? 0.05 : 0.09,
        err = wrap(wishYaw - f.yaw),
        w = clamp(err * (hurry ? 6.5 : 3), -cap, cap);
      f.turning += ((w - f.turning) * DT) / sm;
      f.rate += ((f.turning - f.rate) * DT) / sm;
      f.yaw += f.rate * DT;
      const b = 20 * RAD * Math.tanh(f.turning / (150 * RAD));
      f.bf += ((b - f.bf) * DT) / 0.05;
      f.br += ((f.bf - f.br) * DT) / 0.12;
      const a =
          f.u > wishSpeed * 1.35 + 0.12
            ? (wishSpeed - f.u) / 0.28
            : (wishSpeed - f.u) / (hurry ? 0.14 : 0.32),
        lim = hurry ? 13.3 : 3.8;
      f.acc += ((clamp(a, -lim, lim) - f.acc) * DT) / 0.06;
      f.u += f.acc * DT;
      f.phase += Math.max(1, 1.6 * f.u) * DT;
      const F = [Math.cos(f.yaw), -Math.sin(f.yaw)];
      f.p = add(f.p, F, f.u * TL * DT);
      for (const [s, r] of [
        [0.46, 0.035],
        [-0.42, 0.07],
        [0, 0.2],
      ]) {
        const h = near(add(f.p, F, s * TL));
        if (h.d < r * TL) f.p = add(f.p, h.n, r * TL - h.d);
        for (const [n, at] of WALLS) {
          const c = dot(add(f.p, F, s * TL), n) - at - 0.02;
          if (c < 0) f.p = add(f.p, n, -c);
        }
      }
    };
    const s = stage(
      'd-steer',
      (g, W, H, dt) => {
        const S = Math.min(W / 1.24, (H - 8) / 0.53),
          X = (x) => W / 2 + x * S,
          Y = (z) => H - 6 + z * S;
        rest += dt;
        let n = 0;
        while (rest >= DT - 1e-9 && n++ < 8) {
          rest -= DT;
          if (tick++ % 3 === 0) steer();
          move();
        }
        if (n > 8) rest = 0;
        own += dt;
        if (f.hover) wait += dt;
        if (f.hover && wait > 1.6 && own > 7) {
          gi = (gi + 1) % GOALS.length;
          goal = GOALS[gi];
          wait = 0;
        }
        g.strokeStyle = '#6f93bd';
        g.lineWidth = 2;
        g.strokeRect(X(-0.6), Y(-0.5), 1.2 * S, 0.5 * S);
        text(g, 'glass, where you stand', X(-0.59), Y(-0.018), PALE, 'left', 13);
        g.save();
        g.beginPath();
        g.rect(X(-0.6), Y(-0.5), 1.2 * S, 0.5 * S);
        g.clip();
        for (const [x, z, r] of ROCK) {
          if (on('st-show')) {
            g.beginPath();
            g.arc(X(x), Y(z), (r + 0.105) * S, 0, 7);
            g.strokeStyle = '#ffffff3a';
            g.lineWidth = 1;
            g.setLineDash([3, 5]);
            g.stroke();
            g.setLineDash([]);
          }
          disc(g, X(x), Y(z), r * S, '#7d5a86');
          disc(g, X(x) - r * S * 0.22, Y(z) - r * S * 0.22, r * S * 0.62, '#9674a0');
        }
        g.restore();
        disc(g, X(goal[0]), Y(goal[1]), 7, '#8fe0b8');
        g.beginPath();
        g.arc(X(goal[0]), Y(goal[1]), 13, 0, 7);
        g.strokeStyle = '#8fe0b8';
        g.lineWidth = 2;
        g.stroke();
        const body = [],
          side = [[], []];
        for (let i = 0; i <= 24; i++) {
          const u = i / 24,
            q = u - 0.36,
            k = (f.bf + (f.br - f.bf) * smooth(0.1, 0.8, u)) * 1.25,
            sway =
              Math.sin((f.phase - u) * 6.283) *
              (0.28 * u * u - 0.13 * u + 0.05) *
              0.5 *
              smooth(0.1, 1.5, f.u) *
              1.6,
            x = -q * TL,
            y = ((q * q * k) / 2 + sway) * TL,
            c = Math.cos(f.yaw),
            sn = Math.sin(f.yaw),
            P = [f.p[0] + x * c - y * sn, f.p[1] - x * sn - y * c],
            w = u < 0.78 ? Math.sin(Math.min(u * 1.9 + 0.12, 2.9)) * 0.062 * TL * 2 + 0.004 : 0.006;
          body.push(P);
          side[0].push([P, w]);
        }
        g.beginPath();
        const E = side[0].map(([P, w], i) => {
          const A = body[Math.max(i - 1, 0)],
            B = body[Math.min(i + 1, 24)],
            t = unit([B[0] - A[0], B[1] - A[1]]);
          return [P, [-t[1] * w, t[0] * w]];
        });
        E.forEach(([P, n], i) =>
          i ? g.lineTo(X(P[0] + n[0]), Y(P[1] + n[1])) : g.moveTo(X(P[0] + n[0]), Y(P[1] + n[1])),
        );
        E.reverse().forEach(([P, n]) => g.lineTo(X(P[0] - n[0]), Y(P[1] - n[1])));
        g.closePath();
        g.fillStyle = '#ffd028';
        g.fill();
        if (on('st-show') && !f.hover) {
          for (const [q, w] of seen)
            disc(
              g,
              X(q[0]),
              Y(q[1]),
              5,
              `rgb(${Math.round(mix(143, 255, w))},${Math.round(mix(224, 90, w))},${Math.round(mix(184, 60, w))})`,
            );
          const x = X(f.p[0]),
            y = Y(f.p[1]);
          arrow(g, x, y, want[0] * 62, want[1] * 62, '#ffffff', 2.5);
          if (on('st-av')) arrow(g, x, y, bent[0] * 78, bent[1] * 78, HOT, 4);
        }
      },
      { live: 'always' },
    );
    s.cv.style.cursor = 'crosshair';
    s.cv.addEventListener('pointerdown', (e) => {
      const [x, y] = s.at(e),
        S = Math.min(s.W / 1.24, (s.H - 8) / 0.53);
      goal = [clamp((x - s.W / 2) / S, -0.52, 0.52), clamp((y - s.H + 6) / S, -0.43, -0.07)];
      own = -6;
      wait = 0;
      f.hover = false;
    });
  }

  // ---- swimming spine, swimmingWave() and bendSpine() in src/fish/drawing/swim.ts (clownfish: wave 0.95, curl 1.3)
  {
    const A = [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.28, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.92, 1],
      HW = [
        0.01, 0.03, 0.05, 0.072, 0.088, 0.098, 0.106, 0.107, 0.102, 0.092, 0.077, 0.058, 0.04, 0.029, 0.02,
      ],
      half = (x) => {
        let i = 0;
        while (i < A.length - 2 && x > A[i + 1]) i++;
        return mix(HW[i], HW[i + 1], clamp((x - A[i]) / (A[i + 1] - A[i])));
      };
    let p = 0.2;
    $('sp-play').checked = !calm;
    stage(
      'd-spine',
      (g, W, H, dt) => {
        if (on('sp-play')) p += dt * num('sp-h');
        const T = num('sp-g'),
          Bf = num('sp-f'),
          Br = num('sp-r'),
          TAU = Math.PI * 2,
          S = Math.min(W * 0.72, H * 1.75),
          ox = W / 2 + S * 0.5,
          oy = H / 2,
          L = [],
          R = [],
          M = [],
          pt = (X, w) => {
            const s = X - 0.36,
              amp = (0.28 * X * X - 0.13 * X + 0.05) * (1 + 0.3 * X) * 0.5,
              ph = (p - X / 0.95) * TAU,
              side = Math.sin(ph) * amp * T,
              slope = (Math.cos(ph) * (-TAU / 0.95) * amp + Math.sin(ph) * (0.28 * X - 0.065)) * T,
              k = (Bf + (Br - Bf) * smooth(0.1, 0.8, X)) * 1.25,
              phi = k * s,
              along = s * (1 - (phi * phi) / 6),
              across = s * (phi / 2 - phi ** 3 / 24),
              th = phi - slope;
            return [
              ox + (-(along + 0.36) - side * Math.sin(phi) - w * Math.sin(th)) * S,
              oy + (-across + side * Math.cos(phi) + w * Math.cos(th)) * S,
            ];
          };
        for (let i = 0; i <= 60; i++) {
          const X = i / 60,
            w = half(X);
          L.push(pt(X, -w));
          R.push(pt(X, w));
          M.push(pt(X, 0));
        }
        g.save();
        g.beginPath();
        [...L, ...[...R].reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fillStyle = '#ff7e2a';
        g.fill();
        for (const [a, b] of [
          [0.22, 0.3],
          [0.5, 0.6],
          [0.86, 0.91],
        ]) {
          const q = [],
            n = 8;
          for (let i = 0; i <= n; i++) q.push(pt(mix(a, b, i / n), -half(mix(a, b, i / n))));
          for (let i = n; i >= 0; i--) q.push(pt(mix(a, b, i / n), half(mix(a, b, i / n))));
          g.beginPath();
          q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.closePath();
          g.fillStyle = '#fff';
          g.fill();
        }
        g.restore();
        for (const w of [-1, 1]) disc(g, ...pt(0.1, w * 0.06), S * 0.012, '#111');
        line(g, M, '#ffffffd0', 2);
        line(g, M, '#5b1d0a90', 1);
        const st = pt(0.23, 0);
        disc(g, ...st, 5, '#0a2a55');
        text(g, 'stillest point', st[0], oy + S * 0.19, PALE, 'center', 13);
        line(
          g,
          [
            [st[0], oy + S * 0.19 - 10],
            [st[0], st[1] + 9],
          ],
          PALE,
          1,
        );
        text(g, 'nose', Math.min(ox + 12, W - 40), oy, PALE);
        text(g, 'tail', Math.max(ox - S - 12, 40), oy, PALE, 'right');
      },
      { live: 'always' },
    );
  }

  // ---- what is drawn at which distance, src/coral/polyps.ts, cups.ts, colony.ts
  {
    const s = stage('d-lod', (g, W, H) => {
      const d = num('lo-d'),
        h = num('lo-h'),
        k = 2 * Math.tan((num('lo-f') * Math.PI) / 360),
        limit = Math.min(0.62, (0.0012 * h) / (k * 9)),
        big = Math.min(0.62, (0.0014 * h) / (k * 20)),
        near = 0.15 + 0.75,
        x0 = 14,
        x1 = W - 14,
        X = (v) => mix(x0, x1, clamp(v / 1.2)),
        rows = [
          ['Polyps, 336 triangles each', 0, limit, '#8fe0b8'],
          ['Detailed cups, 936 each', 0, big, '#ffc3a3'],
          ['Simple cups, 90 each', big, 0.62, '#ff8a55'],
          ['Full colony, 150,000', 0, near, '#d9a7e0'],
          ['Light colony, 32,000', near, 1.2, '#a784b8'],
        ],
        rh = (H - 40) / rows.length;
      rows.forEach(([n, a, b, c], i) => {
        const y = 6 + i * rh,
          live = d >= a && d <= b;
        g.globalAlpha = live ? 1 : 0.42;
        g.fillStyle = c;
        g.fillRect(X(a), y + rh * 0.5, X(b) - X(a), rh * 0.36);
        text(g, n, x0, y + rh * 0.26, WHITE, 'left', 14, live ? 700 : 400);
        g.globalAlpha = 1;
      });
      line(
        g,
        [
          [X(d), 4],
          [X(d), H - 30],
        ],
        '#fff',
        2.5,
      );
      for (const v of [0, 0.3, 0.6, 0.9, 1.2])
        text(g, v + ' m', X(v), H - 12, PALE, v === 0 ? 'left' : v === 1.2 ? 'right' : 'center', 13);
      const px = (0.0012 * h) / (k * d);
      $('lod-out').innerHTML =
        `At ${d.toFixed(2)} m a polyp cup covers <b>${px < 10 ? px.toFixed(1) : Math.round(px)} pixels</b>. ${d < limit * 0.7 ? 'Polyps are full size.' : d < limit ? 'Polyps are shrinking away.' : 'Polyps are not drawn.'}`;
    });
  }

  // ---- copy buttons, and ticks for finished experiments
  for (const b of document.querySelectorAll('.copy'))
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(b.previousElementSibling.textContent);
        b.textContent = 'Copied';
      } catch {
        const r = document.createRange();
        r.selectNodeContents(b.previousElementSibling);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        b.textContent = 'Selected';
      }
      setTimeout(() => (b.textContent = 'Copy'), 1500);
    };
  let done = {};
  try {
    done = JSON.parse(localStorage.getItem('reef-done')) || {};
  } catch {}
  document.querySelectorAll('.ex').forEach((e) => {
    const name = e.querySelector('h3').textContent,
      id = 'done-' + name.toLowerCase().replace(/[^a-z]+/g, '-'),
      l = document.createElement('label');
    l.className = 'chk';
    l.htmlFor = id;
    l.innerHTML = `<input type="checkbox" id="${id}"> Done`;
    const c = l.firstChild;
    c.checked = !!done[id];
    c.onchange = () => {
      done[id] = c.checked;
      try {
        localStorage.setItem('reef-done', JSON.stringify(done));
      } catch {}
    };
    e.append(l);
  });
}
