// The same cut is used for the countdown, the podium halo and each portrait.
const circle = Math.PI * 2;
let serial = 0;
export function dial(size, kind = "clock", gold = false) {
  const key = "cut" + serial++,
    count = kind === "clock" ? 12 : 24;
  const colors = gold
    ? ["#fffbe1", "#ffc65d", "#7c380a", "#c47d24"]
    : ["#f2ffff", "#83dfff", "#062366", "#0c58cb"];
  const [white, light, ink, mid] = colors;
  const mark = (a, r) =>
    [Math.sin(a) * r, -Math.cos(a) * r].map((n) => n.toFixed(2)).join(",");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "regalia " + kind);
  svg.setAttribute("viewBox", "-120 -120 240 240");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", size);
  let str = `<defs><linearGradient id="${key}" x1=".2" y1="0" x2=".8" y2="1">
 <stop stop-color="${white}"/><stop offset=".23" stop-color="${mid}"/><stop offset=".31" stop-color="white"/><stop offset=".51" stop-color="${light}"/><stop offset=".63" stop-color="${ink}"/><stop offset=".8" stop-color="${light}"/><stop offset="1" stop-color="${white}"/></linearGradient></defs>
 <g fill="none" stroke="url(#${key})"><circle r="100" stroke-width="1.8"/><circle r="94" stroke-width="1"/><circle r="103.5" stroke-width=".34"/></g>`;
  for (let j = 0; j < 120; j++) {
    const a = (j * circle) / 120;
    str +=
      '<path d="M' +
      mark(a, 96) +
      " L" +
      mark(a, j % 5 ? 98 : 101) +
      '" stroke="' +
      (j % 5 ? light : white) +
      '" stroke-width="' +
      (j % 5 ? 0.44 : 1.2) +
      '"/>';
  }
  function cut(angle, y, w, h) {
    return `<g transform="rotate(${angle}) translate(0 ${y}) scale(${w} ${h})">
    <path d="M0 -1 1 0 0 1 -1 0Z" fill="${mid}" stroke="${white}" stroke-width=".026"/>
    <path d="M0 -1 0 .11 -1 0Z" fill="${white}"/><path d="M0 .11 1 0 0 1Z" fill="${ink}"/>
    <path d="M0 -1 1 0 0 -.19Z M-1 0 0 .11 0 1Z" fill="${light}"/>
    <path d="M0 -.33 .39 0 0 .41 -.39 0Z" fill="url(#${key})"/></g>`;
  }
  for (let j = 0; j < count; j++) {
    const a = (j * 360) / count;
    str += cut(a, -100, j % 3 === 0 ? 5.8 : 3, j % 3 === 0 ? 11 : 5);
    if (kind === "clock")
      str += cut(a, -53, j % 3 === 0 ? 15 : 7, j % 3 === 0 ? 47 : 35);
  }
  if (kind === "clock") {
    for (let i = 0; i < 8; i++) str += cut(22.5 + 45 * i, -30, 10, 26);
    str +=
      `<circle r="27" stroke="url(#${key})" stroke-width="3" fill="${ink}"/>` +
      cut(0, 0, 20, 28);
  }
  svg.innerHTML = str;
  return svg;
}
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const waiting = document.querySelector("#waiting");
waiting.querySelector(".emblem").replaceChildren(dial("100%"));
const sky = document.createElement("canvas");
sky.id = "fireworks";
sky.ariaHidden = "true";
document.querySelector("#sky").after(sky);
const pen = sky.getContext("2d"),
  flares = [];
let kind = "",
  next = 0,
  tickId = 0,
  w,
  h,
  prev = 0,
  hit = 0,
  number = 5;
function size() {
  const ratio = Math.min(1.5, devicePixelRatio, 2100 / innerWidth);
  w = sky.width = Math.round(innerWidth * ratio);
  h = sky.height = Math.round(innerHeight * ratio);
}
size();
addEventListener("resize", size);
const gold = [255, 190, 92],
  ice = [104, 201, 255],
  pearl = [220, 239, 255];
function shell(x, y, radius, clr, t) {
  const dots = Array.from({ length: 95 }, (_, i) => {
    const a = i * 2.39996,
      dist = Math.sqrt(1 - (i / 47.5 - 1) ** 2) * (0.72 + Math.random() * 0.32);
    return [
      Math.sin(a) * dist,
      Math.cos(a) * dist,
      1.26 + Math.random() * 0.93,
      Math.random() * 6.28,
    ];
  });
  flares.push({ x, y, radius, clr, t, dots });
}
function bloom(x, y, r, c, a) {
  const glow = pen.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, "rgba(" + c + "," + a + ")");
  glow.addColorStop(1, "rgba(" + c + ",0)");
  pen.fillStyle = glow;
  pen.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function fireworks(ms) {
  const rich = kind === "count",
    step = rich ? 15 : 32;
  tickId = requestAnimationFrame(fireworks);
  if (ms - prev < step) return;
  prev = ms;
  pen.clearRect(0, 0, w, h);
  pen.globalCompositeOperation = "lighter";
  if (kind === "hour" && ms > next) {
    const x = 0.1 + Math.random() * 0.17;
    const left = Math.random() < 0.5;
    shell(
      left ? x : 1 - x,
      0.15 + 0.17 * Math.random(),
      0.16 + 0.1 * Math.random(),
      left ? gold : ice,
      ms + 520,
    );
    if (Math.random() > 0.5)
      shell(left ? 1 - x : x, 0.21, 0.18, pearl, ms + 970);
    next = ms + 2300 + Math.random() * 2400;
  }
  const scale = Math.min(w, h);
  for (let i = flares.length - 1; i >= 0; i--) {
    const { x, y, radius, clr, t, dots } = flares[i],
      age = (ms - t) / 1000,
      X = w * x,
      Y = h * y,
      r = radius * scale;
    if (age > 2.25) {
      flares.splice(i, 1);
      continue;
    }
    if (age < 0) {
      if (age > -0.52) {
        const a = Y + (h * 0.75 - Y) * (-age / 0.52) ** 1.6;
        bloom(X, a, scale * 0.018, clr, 1);
        pen.fillStyle = "rgba(" + clr + ",.8)";
        pen.fillRect(X, a, 1.6, Math.min(h * 0.75 - a, scale * 0.033));
      }
      continue;
    }
    bloom(X, Y, r * 0.7, clr, 0.37 * Math.exp(-age * 3));
    bloom(X, Y, r * 0.19, pearl, 0.94 * Math.exp(-age * 11));
    const dist = r * (1 - Math.exp(-age * 2.75)),
      old = r * (1 - Math.exp(-Math.max(0, age - 0.095) * 2.75));
    pen.lineWidth = Math.max(1, scale * 0.0019);
    for (const [vx, vy, life, phase] of dots) {
      if (age > life) continue;
      const a = (1 - age / life) * (0.81 + 0.19 * Math.sin(phase + age * 18));
      const u = X + vx * dist,
        v = Y + vy * dist + age * age * r * 0.24;
      pen.strokeStyle = "rgba(" + clr + "," + a + ")";
      pen.beginPath();
      pen.moveTo(X + vx * old, Y + vy * old + (age - 0.095) ** 2 * r * 0.24);
      pen.lineTo(u, v);
      pen.stroke();
      pen.fillStyle = "rgba(255,255,255," + a + ")";
      pen.fillRect(u - 1, v - 1, 2.4, 2.4);
    }
    if (!rich) {
      for (let j = 0; j < 22; j++) {
        const dx = Math.cos(j * 2.7 + age * 3) * r * 0.16;
        pen.fillStyle =
          "rgba(" +
          clr +
          "," +
          Math.max(0, 0.27 - age * 0.12 - j * 0.005) +
          ")";
        pen.fillRect(
          X + dx - j * 1.12,
          h * (0.78 + j * 0.009),
          2.6 * j + 3,
          1.3,
        );
      }
    }
  }
  if (!rich) return;
  const elapsed = Math.max(0, (ms - hit) / 1000),
    power = (6 - number) / 5;
  const R = Math.min(0.392 * h, 0.437 * w);
  pen.save();
  pen.translate(w / 2, h / 2);
  const tint = number < 3 ? gold : ice;
  bloom(0, 0, R * 1.4, tint, 0.12 + 0.17 * Math.exp(-elapsed * 4));
  if (number === 1 && elapsed > 0.56) {
    const f = Math.min(1, (elapsed - 0.56) / 0.44);
    const radius = R * (0.04 + 2 * f ** 3);
    bloom(0, 0, radius * 1.7, pearl, 0.92 * f * f);
    pen.strokeStyle = "rgba(" + pearl + "," + f * 0.87 + ")";
    for (let j = 0; j < 3; j++) {
      pen.beginPath();
      pen.lineWidth = ((1 + j) * scale) / 450;
      pen.ellipse(0, 0, radius * (1.1 + j * 0.21), radius, 0, 0, circle);
      pen.stroke();
    }
  }
  for (let j = 0; j < 196; j++) {
    const a = j * 2.39996 + ms * 0.00005;
    const u = (j * 0.754878 + elapsed * (0.56 + 0.86 * power)) % 1;
    const r = R * (0.69 + u * u * 1.54);
    const x = Math.cos(a),
      y = Math.sin(a);
    pen.strokeStyle =
      "rgba(" +
      (j % 3 ? tint : pearl) +
      "," +
      Math.sin(u * Math.PI) * 0.82 +
      ")";
    pen.lineWidth = ((j % 6 === 0 ? 3 : 1.35) * scale) / 850;
    pen.beginPath();
    pen.moveTo(x * r, y * r);
    const len = R * (0.01 + 0.35 * u * u * (power + 0.35));
    pen.lineTo(x * (r + len), y * (r + len));
    pen.stroke();
  }
  for (let j = 0; j < 4; j++) {
    pen.beginPath();
    pen.lineWidth = ((j === 0 ? 2 : 1) * scale) / 750;
    pen.strokeStyle = "rgba(" + tint + "," + (0.85 - j * 0.18) + ")";
    const a = ms * 0.001 * (j % 2 ? 1 : -1) + (j * Math.PI) / 2;
    pen.arc(0, 0, R * (0.85 + 0.049 * j), a, a + Math.PI * (0.53 + 0.27 * j));
    pen.stroke();
  }
  pen.restore();
}
export function skyMode(state) {
  if (kind === state) return;
  kind = state;
  cancelAnimationFrame(tickId);
  flares.length = 0;
  next = 0;
  pen.clearRect(0, 0, w, h);
  if (state && !reduce.matches) tickId = requestAnimationFrame(fireworks);
}
reduce.addEventListener("change", () => {
  const was = kind;
  kind = "";
  skyMode(was);
});
export function beat(n) {
  number = n;
  hit = performance.now();
  if (reduce.matches) return;
  const y = 0.18 + Math.random() * 0.32;
  for (const x of [0.15, 0.85])
    shell(x, y, 0.23 + (5 - n) * 0.032, n % 2 ? gold : ice, hit);
  if (n < 3)
    for (const x of [0.26, 0.74]) shell(x, 0.63, 0.24, pearl, hit + 370);
}
export function clockFace(active) {
  document.body.classList.toggle("hour", active);
  skyMode(active ? "hour" : "");
  waiting.querySelector("h1").textContent = active
    ? "Последний час"
    : "До начала церемонии";
}
export function finalFace(el) {
  el.classList.add("launch");
  const disc = dial("100%", "countwheel"),
    number = document.createElement("h1");
  el.append(disc, number);
  skyMode("count");
  return (digit) => {
    number.textContent = digit;
    el.dataset.second = digit;
    beat(digit);
    if (!reduce.matches) {
      const strength = 1 + (5 - digit) * 0.08;
      number.animate(
        [
          { opacity: 0, transform: "scale(1.6) rotateX(-35deg)" },
          { opacity: 1, transform: "scale(" + strength + ")", offset: 0.26 },
          {
            opacity: 1,
            transform: "scale(" + (strength - 0.08) + ")",
            offset: 0.84,
          },
          { opacity: 0.2, transform: "scale(.74)" },
        ],
        { duration: 1000, easing: "linear" },
      );
      disc.animate(
        [
          { transform: "scale(.72) rotate(-30deg)", opacity: 0.4 },
          { transform: "scale(1) rotate(0deg)", opacity: 1, offset: 0.36 },
          { transform: "scale(1.07) rotate(12deg)", opacity: 0.7 },
        ],
        { duration: 1000, easing: "ease-out" },
      );
    }
  };
}
