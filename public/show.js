import { icon } from "./event.js";
const $ = (s) => document.querySelector(s),
  stage = $("#stage"),
  reveal = $("#reveal"),
  next = $("#next");
const expand = $("#expand");
document.onfullscreenchange = () =>
  (expand.textContent = document.fullscreenElement
    ? "Выйти из полного экрана"
    : "На весь экран");
expand.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    expand.textContent = "Полный экран недоступен";
  }
};
let awards = [],
  index = 0;
const motionAllowed = () =>
  !matchMedia("(prefers-reduced-motion:reduce)").matches &&
  localStorage.getItem("still") !== "1";
const node = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
function trophy(award) {
  const el = node("div", "show-trophy");
  const n = awards.indexOf(award);
  el.style.setProperty("--x", ((n % 4) * 100) / 3 + "%");
  el.style.setProperty("--y", n < 4 ? "0%" : "100%");
  el.setAttribute("aria-hidden", "true");
  return el;
}
function portrait(i) {
  const el = node("div", "show-photo");
  el.setAttribute("aria-hidden", "true");
  if (["duos", "gala", "pairs"].includes(i.studio) && Number.isInteger(i.panel)) {
    const panels = i.studio === "gala" ? 3 : 2;
    if (i.panel >= 0 && i.panel < panels) {
      el.style.backgroundImage = "url(/album/" + i.studio + ".webp)";
      el.style.backgroundSize = panels * 100 + "% 100%";
      el.style.backgroundPosition = (i.panel * 100) / (panels - 1) + "% center";
      return el;
    }
  }
  const url = typeof i.photo === "string" && /^\/album\/[a-z0-9-]+\.webp$/i.test(i.photo) ? i.photo : null;
  if (!url) return;
  const im = new Image();
  im.alt = "";
  im.src = url;
  im.onerror = () => el.remove();
  el.append(im);
  if (typeof i.partner === "string" && /^\/album\/[a-z0-9-]+\.webp$/i.test(i.partner)) {
    const partner = new Image();
    partner.alt = "";
    partner.src = i.partner;
    partner.onerror = () => partner.remove();
    el.append(partner);
  }
  return el;
}
const get = async (path) => {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw Error();
  return res.json();
};
function title(text) {
  stage.replaceChildren();
  stage.classList.remove("lit", "revealed");
  const brand = node("p", "show-brand", "Youtubers Awards 2026");
  const name = node("h1", "show-title", text);
  const count = node("p", "show-index", String(index + 1).padStart(2, "0") + " / " + String(awards.length).padStart(2, "0"));
  const scene = trophy(awards[index]);
  stage.append(brand, count, scene, name);
  if(motionAllowed()) {
    scene.animate([{opacity:.15,transform:"perspective(800px) rotateY(-18deg) scale(.86)"},{opacity:1,transform:"none"}],{duration:640,easing:"cubic-bezier(.23,1,.32,1)"});
    name.animate([{opacity:0,transform:"perspective(700px) rotateX(-25deg) translateY(12px)"},{opacity:1,transform:"none"}],{duration:460,easing:"cubic-bezier(.23,1,.32,1)"});
  }
  reveal.hidden = false;
  reveal.textContent = "Объявить";
  next.hidden = awards.length < 2;
}
function message(text) {
  const el = document.createElement("p");
  el.textContent = text;
  stage.append(el);
}
next.onclick = () => {
  index = (index + 1) % awards.length;
  title(awards[index].title);
};
async function load() {
  next.hidden = true;
  reveal.disabled = true;
  try {
    awards = await get("/awards.json");
    if (!awards.length) throw Error();
    title(awards[index].title);
    reveal.onclick = announce;
  } catch {
    stage.textContent = "Номинации пока недоступны";
    reveal.textContent = "Обновить";
    reveal.onclick = load;
  } finally {
    reveal.disabled = false;
  }
}
async function announce() {
  const award = awards[index];
  reveal.disabled = next.disabled = true;
  title(award.title);
  try {
    const me = await get("/api/me");
    if (!me.published.includes(award.id)) {
      message("Итоги ещё не опубликованы");
      reveal.textContent = "Проверить";
      return;
    }
    const votes = (i) =>
      me.totals.find((r) => r.category === award.id && r.choice === i.id)?.n ||
      0;
    const top = Math.max(0, ...award.items.map(votes));
    if (!top) {
      message("В этой номинации нет голосов");
      return;
    }
    const winners = award.items.filter((i) => votes(i) === top);
    stage.classList.add("revealed");
    const total = award.items.reduce((sum,i) => sum + votes(i), 0);
    const board = node("div", "winner-board");
    for (const item of winners) {
      const winner = node("article", "winner-card");
      const photo = portrait(item);
      if (photo) winner.append(photo);
      winner.append(node("h2", "winner-name", item.name));
      winner.append(node("p", "winner-votes", top + " из " + total + " · " +
        ((top / total) * 100).toLocaleString("ru", {maximumFractionDigits:1}) + "%"));
      board.append(winner);
    }
    stage.append(node("p", "winner-label", winners.length > 1 ? "Первое место разделили" : "Победитель 2026"), board);
    reveal.textContent = "Повторить";
    if (motionAllowed()) {
      const wave = node("div", "reveal-wave");
      wave.setAttribute("aria-hidden", "true");
      stage.prepend(wave);
      wave.animate([
        {opacity:0, transform:"scale(.92) rotate(-8deg)"},
        {opacity:.8, transform:"scale(1) rotate(0deg)",offset:.35},
        {opacity:0, transform:"scale(1.14) rotate(8deg)"}
      ], {duration:1100,easing:"cubic-bezier(.23,1,.32,1)"}).finished.catch(()=>{}).finally(()=>wave.remove());
      await board.animate([
        {opacity:0,transform:"translateY(18px) scale(.97)"},
        {opacity:1,transform:"none"}
      ],{duration:780,easing:"cubic-bezier(.23,1,.32,1)"}).finished.catch(()=>{});
    }
  } catch {
    message("Нет связи. Попробуй ещё раз.");
  } finally {
    reveal.disabled = next.disabled = false;
  }
}
next.insertAdjacentHTML("beforeend", icon("chevron-right"));
document.onkeydown = (e) => {
  if (e.repeat || e.target.closest("button,a")) return;
  if (e.key === "ArrowRight" && !next.hidden) next.click();
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!reveal.disabled && !reveal.hidden) reveal.click(); }
};
load();
