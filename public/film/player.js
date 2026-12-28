import { openFilm } from "./package.js";

const el = selector => document.querySelector(selector);
const status = el("#status"), file = el("#ticket"), button = el("#watch");
const video = el("video"), progress = el("progress"), cover = el("section");
let source;

function promptUser(message, label, action) {
  cover.hidden = false;
  video.hidden = true;
  progress.hidden = true;
  status.textContent = message;
  button.textContent = label;
  button.onclick = action;
  button.hidden = false;
}
function choose(message) {
  promptUser(message, "Выбрать файл доступа", () => file.click());
}
function play() {
  cover.hidden = true;
  video.hidden = false;
  video.focus();
  video.play().catch(() => {
    if (!video.error && video.paused && !video.ended)
      promptUser("Фильм готов к просмотру", "Смотреть фильм", play);
  });
}
function release() {
  if (source) URL.revokeObjectURL(source);
  source = undefined;
}
async function unlock(ticket) {
  button.hidden = true;
  progress.value = 0;
  progress.hidden = false;
  status.textContent = "Открываем фильм…";
  try {
    const buffers = await openFilm(ticket, async name => {
      const response = await fetch(new URL(name + "?v=26", import.meta.url), { credentials: "omit" });
      if (!response.ok) throw new Error("load");
      return response.arrayBuffer();
    }, fraction => {
      progress.value = fraction;
      status.textContent = "Загружено " + Math.round(fraction * 100) + "%";
    });
    source = URL.createObjectURL(new Blob(buffers, { type: "video/mp4" }));
    video.src = source;
    play();
  } catch (error) {
    if (error.message === "ticket") choose("Этот ключ не подошёл. Проверь ссылку или выбери другой файл.");
    else promptUser("Загрузка прервалась. Проверь подключение к сети.", "Попробовать ещё раз", () => unlock(ticket));
  }
}
video.addEventListener("ended", () => {
  if (document.fullscreenElement === video) document.exitFullscreen().catch(() => {});
  promptUser("С Новым годом, друзья!", "Посмотреть ещё раз", () => {
    video.currentTime = 0;
    play();
  });
  button.focus();
});
video.addEventListener("error", () => {
  release();
  choose("Не удалось воспроизвести фильм. Попробуй другой браузер.");
});
window.addEventListener("pagehide", event => {
  if (!event.persisted) release();
});
file.onchange = async () => {
  const selected = file.files[0];
  file.value = "";
  if (!selected) return;
  if (selected.size !== 32) return choose("Выбери файл доступа с расширением .mogg");
  try { await unlock(await selected.arrayBuffer()); }
  catch { choose("Не удалось прочитать файл доступа."); }
};

// A fragment is local to the browser. Remove it from the history entry, too.
function start() {
  const code = location.hash.slice(1);
  if (code) history.replaceState(null, "", location.pathname);
  if (!crypto.subtle) {
    status.textContent = "Для просмотра открой сайт по HTTPS в современном браузере.";
    return;
  }
  if (!code) return choose(status.textContent);
  if (!/^[\w-]{43}$/.test(code)) return choose("Ссылка неполная. Проверь её или выбери файл доступа.");
  const bytes = atob(code.replaceAll("-", "+").replaceAll("_", "/") + "=");
  unlock(Uint8Array.from(bytes, c => c.charCodeAt(0)));
}
start();
