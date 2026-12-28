import { clockFace, finalFace, skyMode } from "./gala.js";
export const $ = (q) => document.querySelector(q);
export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const target = Date.parse($("time").dateTime);
const digits = [...document.querySelectorAll("#clock b")];
for (const b of digits) {
  const unit = document.createElement("small");
  unit.textContent = b.nextSibling.textContent;
  b.nextSibling.replaceWith(unit);
}
const units = [
  ["день", "дня", "дней"],
  ["час", "часа", "часов"],
  ["минута", "минуты", "минут"],
  ["секунда", "секунды", "секунд"],
];
let offset = 0,
  timer,
  synced = false;
let hour, overlay, showDigit, lastSecond, previewEnd;
export const remaining = () => (previewEnd ?? target - offset) - Date.now();
export function rehearseHour() {
  if (!document.body.hasAttribute("data-test") || !running) return;
  previewEnd = Date.now() + 3599000;
  clearTimeout(timer);
  tick();
}
function tick() {
  const n = Math.max(0, Math.ceil(remaining() / 1000));
  const active = n > 0 && n <= 3600;
  if (hour !== active) {
    hour = active;
    clockFace(active);
  }
  const parts = [
    Math.floor(n / 86400),
    Math.floor(n / 3600) % 24,
    Math.floor(n / 60) % 60,
    n % 60,
  ];
  parts.forEach((v, i) => {
    const b = digits[i],
      s = String(v).padStart(2, "0");
    if (s !== b.textContent) {
      if (!reduced.matches && i === 3)
        b.animate([{ opacity: 0.55, transform: "translateY(-3%)" }, {}], {
          duration: 270,
          easing: "ease-out",
        });
      b.textContent = s;
    }
    b.nextElementSibling.textContent =
      units[i][
        v % 100 >= 11 && v % 100 <= 14
          ? 2
          : v % 10 === 1
            ? 0
            : v % 10 >= 2 && v % 10 <= 4
              ? 1
              : 2
      ];
  });
  if (synced && n <= 5) window.dispatchEvent(new Event("last-seconds"));
  if (!running) return;
  if (!document.body.hasAttribute("data-test")) {
    if (synced && n && n <= 5) {
      if (!overlay) {
        overlay = document.createElement("section");
        $("#waiting").style.visibility = "hidden";
        $("#stage").append(overlay);
        showDigit = finalFace(overlay);
      }
      if (n !== lastSecond) showDigit(n);
      lastSecond = n;
    } else if (overlay) {
      overlay.remove();
      overlay = null;
      lastSecond = null;
      $("#waiting").style.visibility = "";
      clockFace(active);
    }
  }
  if (!n) {
    $("h1").textContent = "Время церемонии";
    if (synced && !document.body.hasAttribute("data-test") && !$("#watch-film")) {
      const film = document.createElement("a");
      film.id = "watch-film";
      film.className = "cta";
      film.href = "/film.html";
      film.textContent = "Смотреть фильм МОГГ";
      $("#actions").append(film);
    }
    window.dispatchEvent(new Event("midnight"));
    return;
  }
  timer = setTimeout(tick, Math.max(20, remaining() - (n - 1) * 1000 + 5));
}
export function stopClock() {
  clearTimeout(timer);
  running = false;
  document.body.classList.remove("hour");
  skyMode("");
}
let running = true;
async function sync() {
  if (!running) return;
  try {
    const before = Date.now();
    const r = await fetch(location.pathname, {
      method: "HEAD",
      cache: "no-store",
    });
    const date = Date.parse(r.headers.get("Date"));
    if (r.ok && Number.isFinite(date))
      offset = date + 500 - (before + Date.now()) / 2;
  } catch {}
  synced = true;
  if (running) {
    clearTimeout(timer);
    tick();
  }
}
tick();
sync();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) sync();
});
setInterval(() => {
  if (!document.hidden && running) sync();
}, 300000);
const full = $("#full");
let wake;
async function keepAwake() {
  if (!document.fullscreenElement || document.hidden) {
    await wake?.release();
    wake = null;
    return;
  }
  if (navigator.wakeLock && (!wake || wake.released)) {
    try {
      wake = await navigator.wakeLock.request("screen");
    } catch {}
  }
}
document.addEventListener("visibilitychange", keepAwake);
document.addEventListener("fullscreenchange", keepAwake);
if (!document.fullscreenEnabled) full.hidden = true;
full.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("#notice").textContent = "Полный экран недоступен";
  }
};
document.addEventListener("fullscreenchange", () => {
  const title = document.fullscreenElement
    ? "Выйти из полного экрана"
    : "На весь экран";
  full.ariaLabel = title;
  full.title = title + " (F)";
  full
    .querySelector("path")
    .setAttribute(
      "d",
      document.fullscreenElement
        ? "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"
        : "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
    );
});
document.addEventListener("keydown", (e) => {
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === "KeyF" && !e.repeat)
    full.click();
});
const canvas = $("#snow"),
  ctx = canvas.getContext("2d");
let w,
  h,
  last = 0,
  raf,
  particles = [];
const flakes = Array.from({ length: 155 }, () => [
  Math.random(),
  Math.random(),
  Math.random(),
  Math.random() * 6.28,
]);
function resize() {
  w = canvas.width = innerWidth;
  h = canvas.height = innerHeight;
}
resize();
addEventListener("resize", resize);
export function burst(gold = false) {
  if (reduced.matches) return;
  for (let i = 0; i < 145; i++) {
    const a = Math.random() * Math.PI * 2,
      v = (Math.random() * 0.55 + 0.08) * h;
    particles.push({
      x: w * 0.5,
      y: h * 0.45,
      dx: Math.sin(a) * v,
      dy: Math.cos(a) * v,
      color: gold ? "#ffdc8c" : "#a5efff",
      t: performance.now(),
      life: 1000 + Math.random() * 1700,
    });
  }
}
function draw(now) {
  raf = requestAnimationFrame(draw);
  if (now - last < (particles.length ? 13 : 30)) return;
  last = now;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#d2f3ff";
  for (const [x, y, z, phi] of flakes) {
    ctx.globalAlpha =
      0.14 + (0.5 + 0.45 * Math.sin(phi + now * 0.001)) * z * 0.7;
    ctx.beginPath();
    ctx.arc(
      w * x + Math.sin(phi + now * 0.00037) * 24,
      (y * h + now * (0.004 + z * 0.014)) % h,
      0.4 + z * z * 1.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  particles = particles.filter((p) => now - p.t < p.life);
  for (const p of particles) {
    const t = (now - p.t) / 1000,
      d = 1 - Math.exp(-2 * t);
    ctx.globalAlpha = Math.max(0, 1 - (t * 1000) / p.life);
    ctx.fillStyle = p.color;
    ctx.save();
    ctx.translate(p.x + p.dx * d, p.y + p.dy * d + h * 0.09 * t * t);
    ctx.rotate(p.dx + t * 5);
    ctx.fillRect(-2, -3, 4 * Math.cos(t * 7 + p.dx), 7);
    ctx.restore();
  }
}
function motion() {
  cancelAnimationFrame(raf);
  ctx.clearRect(0, 0, w, h);
  if (!reduced.matches && !document.hidden) raf = requestAnimationFrame(draw);
}
motion();
reduced.addEventListener("change", motion);
document.addEventListener("visibilitychange", motion);
