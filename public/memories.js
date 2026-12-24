import { icon } from "./event.js";
const canMove = () =>
  !document.documentElement.classList.contains("still") &&
  !matchMedia("(prefers-reduced-motion:reduce)").matches;
const quotes = [
  ["Кажется, началось", 5],
  ["Глубоко не копаем", 3],
  ["Это что такое", 3],
  ["Я не понимаю", 4],
  ["Плюс спать скоро", 3],
  ["Всё нормально", 3],
  ["Curly bitch today", 3],
  ["Ахахахахахах", 7],
  ["Могг баттл"],
  ["А потом в Клуб Клуб"],
  ["Але, моггеры"],
  ["Штольня мит"],
];
export function memories() {
  const box = document.querySelector("#memories");
  const photos = (document.body.dataset.localRoll || "")
    .split(",")
    .filter((n) => /^\d+$/.test(n));
  let idx = Number(sessionStorage.getItem("rollIndex")) % quotes.length || 0;
  box.innerHTML =
    '<h2>Могг за год</h2><p>Фразы из чата</p><div class="snap"><img loading="lazy" alt=""><div aria-live="polite"><blockquote></blockquote><small></small></div></div><div class="extras"><button class="option">' +
    icon("refresh-cw") +
    'Ещё мем</button><a class="option" href="#vote-meme">' +
    icon("laugh") +
    "Мем года</a></div>";
  const img = box.querySelector("img");
  function play() {
    sessionStorage.setItem("rollIndex", String((idx + 1) % quotes.length));
    const [text, count] = quotes[idx];
    img.src = photos.length
      ? "/album/" + photos[idx % photos.length] + ".webp"
      : ["/avatar.png", "/hosts.webp", "/prism.webp"][idx % 3];
    img.alt = photos.length ? "Фото из чата · " + (idx + 1) : "";
    box.querySelector("blockquote").textContent = "«" + text + "»";
    box.querySelector("small").textContent = count
      ? "В чате " + count + " " + (count <= 4 ? "раза" : "раз")
      : "Из переписки";
    if (canMove())
      box.querySelector(".snap").animate(
        [
          { opacity: 0.3, transform: "translateY(7px) rotate(-1deg)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 300, easing: "ease-out" },
      );
  }
  box.querySelector("button").onclick = () => {
    idx = (idx + 1) % quotes.length;
    play();
  };
  play();
}
export function album(tile, item, openModal) {
  const list = item.album?.filter((path) =>
    /^\/album\/[a-z0-9-]+\.(mp4|webp)$/.test(path),
  );
  if (!list?.length) return;
  const poster = (p) => p.replace(/\.mp4$/, ".webp");
  const art = tile.querySelector(".art");
  if (list.length >= 3 && !item.originals) {
    art.classList.add("montage");
    for (const path of list.slice(1, 3)) {
      const im = new Image();
      im.loading = "lazy";
      im.alt = "";
      im.src = poster(path);
      art.append(im);
    }
  }
  const btn = document.createElement("button");
  btn.className = "option reel-open";
  btn.innerHTML =
    list.length === 1
      ? list[0].endsWith(".mp4")
        ? icon("play") + "Фрагмент"
        : icon("gallery-horizontal") + "Фото"
      : icon("gallery-horizontal") + "Кадры · " + list.length;
  btn.setAttribute("aria-label", "Кадры — " + item.name);
  tile.append(btn);
  btn.onclick = () => {
    openModal(
      item.name,
      '<section class="reel"><p></p><div class="screen"></div><div class="strip"></div><div class="transport"><button aria-label="Предыдущий кадр" class="prev"></button><button class="option run"></button><button aria-label="Следующий кадр" class="next"></button></div><small aria-live="polite"></small></section>',
    );
    const root = document.querySelector(".reel"),
      dialog = root.closest("dialog"),
      screen = root.querySelector(".screen"),
      run = root.querySelector(".run");
    const caption = root.querySelector("p");
    caption.hidden = item.originals && item.review === item.name;
    caption.textContent = item.originals
      ? item.review
      : (item.confirmed ? "В чате · " : "Предварительный отбор · в чате ") +
        item.review;
    let at = 0,
      timer,
      playing = false;
    const thumbs = list.map((p, i) => {
      const t = document.createElement("button");
      t.setAttribute(
        "aria-label",
        (p.endsWith(".mp4") ? "Видео " : "Фото ") + (i + 1),
      );
      t.innerHTML =
        '<img alt="" src="' +
        poster(p) +
        '">' +
        (p.endsWith(".mp4") ? icon("play") : "");
      t.onclick = () => show(i, false);
      root.querySelector(".strip").append(t);
      return t;
    });
    function stop() {
      clearTimeout(timer);
      playing = false;
      screen.querySelector("video")?.pause();
      run.innerHTML = icon("play") + "Смотреть";
    }
    function advance() {
      if (at + 1 < list.length) show(at + 1, true);
      else stop();
    }
    function show(i, go) {
      stop();
      playing = go;
      at = (i + list.length) % list.length;
      const path = list[at],
        isVideo = path.endsWith(".mp4");
      const media = document.createElement(isVideo ? "video" : "img");
      if (isVideo) {
        media.muted = true;
        media.playsInline = true;
        media.controls = true;
        media.onpause = () => {
          if (!media.ended && playing && screen.contains(media)) stop();
        };
        media.onplay = () => {
          if (screen.contains(media)) {
            playing = true;
            run.innerHTML = icon("pause") + "Пауза";
          }
        };
        media.poster = poster(path);
        media.onended = () => {
          if (playing) advance();
        };
      } else media.alt = item.name + " · " + (at + 1);
      media.onerror = () => {
        if (screen.contains(media)) {
          stop();
          screen.textContent = "Кадр недоступен. Выбери соседний.";
        }
      };
      media.src = path;
      screen.replaceChildren(media);
      thumbs.forEach((t, j) => t.setAttribute("aria-pressed", at === j));
      root.querySelector("small").textContent = at + 1 + " из " + list.length;
      if (canMove())
        media.animate(
          [
            { opacity: 0.5, transform: "scale(.98)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 220 },
        );
      if (go) {
        run.innerHTML = icon("pause") + "Пауза";
        if (isVideo)
          media.play().catch(() => {
            if (screen.contains(media)) stop();
          });
        else timer = setTimeout(advance, 2200);
      }
    }
    run.onclick = () =>
      playing
        ? stop()
        : show(at === list.length - 1 && list.length > 1 ? 0 : at, true);
    root.querySelector(".prev").onclick = () => show(at - 1, false);
    root.querySelector(".next").onclick = () => show(at + 1, false);
    if (list.length === 1) {
      root
        .querySelectorAll(".transport .prev,.transport .next,.strip")
        .forEach((el) => (el.hidden = true));
      if (!list[0].endsWith(".mp4")) run.hidden = true;
    }
    dialog.addEventListener("close", stop, { once: true });
    root.onkeydown = (e) => {
      if (e.target.tagName === "VIDEO") return;
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        show(at + (e.key === "ArrowLeft" ? -1 : 1), false);
      }
    };
    let start;
    screen.ontouchstart = (e) => (start = e.touches[0].clientX);
    screen.ontouchend = (e) => {
      const dx = e.changedTouches[0].clientX - start;
      if (Math.abs(dx) > 60 && e.target.tagName !== "VIDEO")
        show(at + (dx < 0 ? 1 : -1), false);
    };
    show(0, canMove());
    if (!run.hidden) run.focus({ preventScroll: true });
  };
}
