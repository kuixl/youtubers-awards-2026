const $ = (s) => document.querySelector(s);
const dialog = $("dialog"),
  content = $("#content"),
  vote = $("#vote");
let me, awards, timer;
import { icon, motion, adminPanel, entrance } from "./event.js?v=results-panel";
import { mountTrophies, setTrophyArt } from "./trophy.js";
import { attachPlayer } from "./player.js";
import { memories, album } from "./memories.js";
memories();
motion();
function modal(title, body) {
  dialog.classList.remove("scores", "admin");
  $("#title").textContent = title;
  content.innerHTML = body;
  if (!dialog.open) dialog.showModal();
  $("#close").focus();
}
$("#close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
};
function toast(msg) {
  clearTimeout(timer);
  $("#toast").textContent = msg;
  $("#toast").className = "toast-visible";
  timer = setTimeout(() => ($("#toast").className = ""), 3300);
}
async function request(path, data) {
  const r = await fetch(
    path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  if (!r.ok) throw Error(r.status);
  return r.json();
}
document.addEventListener("click", (e) => {
  const info = e.target.closest("[data-info]")?.dataset.info;

  if (info) {
    dialog.close();
    location.hash = info === "rules" ? "faq" : "about";
  }
});
const story = $(".story");
$(".prev").innerHTML = icon("chevron-left");
$(".next").innerHTML = icon("chevron-right");
$("#about").insertAdjacentHTML(
  "beforeend",
  '<div class="extras"><a href="#vote">' +
    icon("vote") +
    'Выбрать фаворита</a><button id="share">' +
    icon("share-2") +
    "Поделиться</button></div>",
);
$("#share").onclick = async () => {
  const url = location.origin + "/";
  try {
    if (me?.local) {
      modal(
        "Локальный просмотр",
        "Ссылка работает только на этом компьютере. После публикации здесь можно будет отправить друзьям адрес премии.",
      );
      return;
    }
    if (navigator.share) await navigator.share({ title: document.title, url });
    else {
      await navigator.clipboard.writeText(url);
      toast("Ссылка скопирована");
    }
  } catch (err) {
    if (err.name !== "AbortError") toast("Скопируй адрес из строки браузера");
  }
};
const slides = [
  story.innerHTML,
  '<img src="hosts.webp" alt="Андрей и Никита"><h2>Голосование</h2><p>Выбери по одному номинанту в каждой категории. Пока голосование открыто, выбор можно изменить.</p>',
  '<img src="prism.webp" alt=""><h2>Вручение наград</h2><p>На новогодней встрече откроем результаты и узнаем, как проголосовала вся компания.</p>',
];
let slide = 0;
function turn(delta) {
  slide = (slide + delta + slides.length) % slides.length;
  story.innerHTML = slides[slide];
  if (
    !document.documentElement.classList.contains("still") &&
    !matchMedia("(prefers-reduced-motion:reduce)").matches
  )
    story.animate(
      [
        { opacity: 0, transform: "translateX(" + delta * 18 + "px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, easing: "ease-out" },
    );
}
$(".prev").onclick = () => turn(-1);
$(".next").onclick = () => turn(1);
let x;
story.ontouchstart = (e) => (x = e.touches[0].clientX);
story.ontouchend = (e) => {
  let d = e.changedTouches[0].clientX - x;
  if (Math.abs(d) > 55) turn(d < 0 ? 1 : -1);
};
const highlight = new IntersectionObserver(
  (entries) => {
    for (const e of entries)
      if (e.isIntersecting) {
        document
          .querySelectorAll("nav>*")
          .forEach((link, i) =>
            link.classList.toggle(
              "active",
              ["about", "vote", "memories", "faq"][i] === e.target.id,
            ),
          );
      }
  },
  { rootMargin: "-22% 0px -62% 0px" },
);
document
  .querySelectorAll("main>section,#vote")
  .forEach((el) => highlight.observe(el));
$("#menu").onclick = () => {
  modal(
    "Меню",
    '<a class="option" href="#vote">Номинации</a><a class="option" href="#memories">Мемы</a><button class="option" data-info="about">О премии</button><button class="option" data-info="rules">Вопрос-ответ</button>',
  );
  if (!document.querySelector("#recap").hidden)
    content.insertAdjacentHTML(
      "beforeend",
      '<a class="option" href="#recap">Итоги года</a>',
    );
  content
    .querySelectorAll("a")
    .forEach((a) => (a.onclick = () => dialog.close()));
};
function login(pending) {
  const links = ["telegram", "google"]
    .map((k) => {
      if (k === "telegram" && me.telegramBot)
        return '<button class="option" id="telegram-login">' + icon("send") + "Войти через Telegram</button><p role=\"status\" hidden></p>";
      const name = k === "google" ? "Google (Gmail)" : "Telegram";
      return me.ready.includes(k)
        ? '<a class="option" href="/api/auth/' +
            k +
            '">' +
            icon(k === "telegram" ? "send" : "mail") +
            "Войти через " +
            name +
            "</a>"
        : '<button class="option" disabled>' +
            icon(k === "telegram" ? "send" : "mail") +
            name +
            " · вход пока недоступен</button>";
    })
    .join("");
  modal(
    "Вход",
    "<p>" +
      (!me.ready.length && !me.local
        ? "Вход пока не подключён. Можно посмотреть номинации и вернуться позже."
        : pending
        ? "Войди, чтобы подтвердить свой голос."
        : "Войди, чтобы голосовать и видеть свой выбор.") +
      "</p>" +
      links +
      (me.local
        ? '<button class="primary" id="demo">Тестовый вход</button>'
        : ""),
  );
  const save = () =>
    pending
      ? sessionStorage.setItem("pending", JSON.stringify(pending))
      : sessionStorage.removeItem("pending");
  content.querySelectorAll("a").forEach((a) => (a.onclick = save));
  const telegram = $("#telegram-login");
  if (telegram) telegram.onclick = () => openTelegramLogin(telegram, save);
  if (me.local)
    $("#demo").onclick = async () => {
      save();
      try {
        await request("/api/demo", {});
        location.assign("/?demo#vote");
      } catch {
        modal("Ошибка", "Не удалось войти. Попробуй ещё раз.");
      }
    };
}
const telegramAttemptKey = "telegram-login-attempt";
function reloadAfterTelegram() {
  sessionStorage.removeItem(telegramAttemptKey);
  history.replaceState(null, "", "/#vote");
  location.reload();
}
function waitForTelegramApproval(form) {
  const events = new AbortController();
  let checking = false;
  const stop = () => {
    events.abort();
    clearInterval(interval);
  };
  const check = async () => {
    if (!form.isConnected || !dialog.open) return stop();
    if (document.hidden || checking || form.querySelector("button").disabled) return;
    checking = true;
    try {
      const state = await request("/api/telegram/finish", {});
      if (state.ok) {
        stop();
        reloadAfterTelegram();
      }
    } catch (error) {
      if (error.message === "410") {
        const state = await request("/api/me").catch(() => null);
        stop();
        if (state?.logged) reloadAfterTelegram();
        else {
          sessionStorage.removeItem(telegramAttemptKey);
          form.querySelector('[role="status"]').textContent = "Ссылка истекла. Начни вход снова.";
        }
      }
    } finally {
      checking = false;
    }
  };
  const interval = setInterval(check, 2000);
  window.addEventListener("focus", check, { signal: events.signal });
  document.addEventListener("visibilitychange", check, { signal: events.signal });
  dialog.addEventListener("close", () => {
    sessionStorage.removeItem(telegramAttemptKey);
    stop();
  }, { once: true, signal: events.signal });
}
function showTelegramWaiting({ url, requestNumber }) {
  modal("Вход через Telegram",
    '<p>Нажми Start, сверь номер запроса <strong data-telegram-request></strong> и выбери «Подтвердить вход». Затем вернись в эту вкладку.</p>' +
    '<a class="option" data-open-bot target="_blank" rel="noopener noreferrer">' + icon("send") + 'Открыть бота</a>' +
    '<form><p>Можно также войти по коду из сообщения бота.</p>' +
    '<input aria-label="Код от бота" autocomplete="one-time-code" autocapitalize="characters" maxlength="10" required>' +
    '<button class="option">Войти по коду</button><p role="status"></p></form>',
  );
  content.querySelector("[data-open-bot]").href = url;
  content.querySelector("[data-telegram-request]").textContent = requestNumber;
  const form = content.querySelector("form");
  waitForTelegramApproval(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector("button");
    const code = form.querySelector("input").value.trim().toUpperCase();
    const feedback = form.querySelector('[role="status"]');
    if (!/^[0-9A-F]{10}$/.test(code)) {
      feedback.textContent = "Введи десять символов из сообщения бота.";
      return;
    }
    submit.disabled = true;
    try {
      await request("/api/telegram/finish", { code });
      reloadAfterTelegram();
    } catch (error) {
      feedback.textContent = error.message === "410"
        ? "Начни вход снова, чтобы получить новую ссылку."
        : "Код не принят. Проверь сообщение бота и попробуй снова.";
      submit.disabled = false;
    }
  };
}
async function openTelegramLogin(button, save) {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  button.disabled = true;
  try {
    const { url, requestNumber } = await request("/api/telegram/start", {});
    if (!dialog.open || !button.isConnected) {
      tab?.close();
      return;
    }
    save();
    const attempt = { url, requestNumber, expires: Date.now() + 600000 };
    sessionStorage.setItem(telegramAttemptKey, JSON.stringify(attempt));
    showTelegramWaiting(attempt);
    if (tab && !tab.closed) tab.location.replace(url);
  } catch {
    tab?.close();
    if (button.isConnected) {
      const feedback = button.nextElementSibling;
      feedback.hidden = false;
      feedback.textContent = "Не удалось открыть Telegram. Попробуй ещё раз.";
      button.disabled = false;
    }
  }
}
$("#account").onclick = () => {
  if (!me) return location.reload();
  if (!me.logged) return login();
  const filled = awards.filter((a) => me.votes[a.id]).length;
  modal(
    "Мои голоса",
    `<div class="cabinet"><p>Твой выбор · ${filled} из ${awards.length}</p>
    <div class="vote-strip">${awards.map((a) => `<i class="${me.votes[a.id] ? "lit" : ""}"></i>`).join("")}</div>
    <div class="shelf">${awards
      .map((a) => {
        const choice = a.items.find((i) => i.id === me.votes[a.id]);
        return `<a class="choice" href="#vote-${a.id}" data-picked="${!!choice}"><i aria-hidden="true"></i><span><small>${a.title}</small><b>${choice?.name || (me.closed ? "Без голоса" : "Выбрать")}</b></span>${icon(choice ? "circle-check" : "chevron-right")}</a>`;
      })
      .join("")}</div></div><button class="option">Выйти</button>`,
  );
  content.querySelectorAll(".choice").forEach((link, index) => {
    setTrophyArt(link.querySelector("i"), awards[index], index);
    link.onclick = () => dialog.close();
  });
  dialog.scrollTop = 0;
  const signout = content.querySelector("button");
  signout.insertAdjacentHTML("afterbegin", icon("log-out"));
  if (!me.invited) {
    const invite = document.createElement("button");
    invite.className = "option";
    invite.textContent = "Ввести приглашение";
    invite.onclick = () => redeem();
    signout.before(invite);
  }
  if (me.canViewResults || me.admin) {
    signout.insertAdjacentHTML(
      "beforebegin",
      '<button class="option" id="manage">' +
        icon("shield-check") +
        (me.admin ? "Панель организатора" : "Результаты голосования") +
        "</button>",
    );
    $("#manage").onclick = () =>
      adminPanel({ modal, request, awards, content, dialog, organizer: me.admin });
  }
  signout.onclick = async () => {
    try {
      await request("/api/logout", {});
      location.reload();
    } catch {
      modal("Ошибка", "Не удалось выйти. Обнови страницу.");
    }
  };
};
let displayed;
function render() {
  if (me.published.length && !$("#stage-link"))
    $("#about .extras").insertAdjacentHTML(
      "beforeend",
      '<a id="stage-link" href="/show">' +
        icon("presentation") +
        "Вручение</a>",
    );
  $("#account").setAttribute("aria-label", me.logged ? "Мои голоса" : "Войти");
  $("#account span").textContent = me.logged ? "Мои голоса" : "Войти";
  if (me.published.length) {
    $("nav a").textContent = "Победители";
    $(".intro a").firstChild.textContent = "Итоги ";
  }
  if (me.closed && !me.published.length)
    $(".intro a").textContent = "Номинации";
  routeBallot();
}

function routeBallot() {
  const previous = displayed;
  displayed = awards.find((a) => location.hash === "#vote-" + a.id);
  if (previous === displayed && vote.querySelector("section")) return;
  const section = document.createElement("section");
  vote.replaceChildren(section);
  if (displayed) {
    section.id = "vote-" + displayed.id;
    renderCategory(section, displayed);
    if (
      !document.documentElement.classList.contains("still") &&
      !matchMedia("(prefers-reduced-motion:reduce)").matches
    ) {
      section.querySelectorAll(".nominee").forEach((tile, n) =>
        tile.animate(
          [
            { opacity: 0, transform: "translateY(16px) scale(.97)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 320,
            delay: Math.min(n, 6) * 42,
            easing: "cubic-bezier(.2,.8,.2,1)",
            fill: "backwards",
          },
        ),
      );
    }
    section.querySelector("h2").focus({ preventScroll: true });
    section.scrollIntoView({ behavior: "instant" });
  } else {
    section.innerHTML =
      '<h2 tabindex="-1">Номинации</h2><p class="status"></p><div class="category-list"></div>';
    section.querySelector(".status").textContent = !awards.length
      ? "Скоро здесь появятся номинации."
      : me.closed
        ? me.phase === "draft"
          ? "Голосование скоро откроется"
          : me.published.length
            ? "Объявлены результаты"
            : "Голосование закрыто"
        : me.logged
          ? "Твои голоса · " +
            awards.filter((a) => me.votes[a.id]).length +
            " из " +
            awards.length
          : "Выбери номинацию";
    for (const a of awards) {
      const link = document.createElement("a");
      link.href = "#vote-" + a.id;
      link.className = "category";
      const state = me.published.includes(a.id)
        ? "Итоги"
        : me.closed
          ? me.phase === "draft"
            ? "Скоро"
            : "Ждём итогов"
          : me.votes[a.id]
            ? "Голос учтён"
            : "Без голоса";
      const n = a.items.length;
      const noun = new Intl.PluralRules("ru").select(n);
      const count =
        n +
        " " +
        (noun === "one"
          ? "номинант"
          : noun === "few"
            ? "номинанта"
            : "номинантов");
      link.innerHTML =
        '<span class="crest">' +
        icon(a.crest || "trophy") +
        "</span><span><b>" +
        a.title +
        "</b><small>" +
        count +
        " · " +
        state +
        "</small></span>" +
        icon(me.votes[a.id] && !me.closed ? "circle-check" : "chevron-right");
      section.querySelector(".category-list").append(link);
    }
    mountTrophies(section, awards, previous?.id);
    if (location.hash.startsWith("#vote")) {
      const origin =
        section.querySelectorAll(".category")[awards.indexOf(previous)];
      (origin || section.querySelector("h2")).focus({ preventScroll: true });
      vote.scrollIntoView({ behavior: "instant" });
      origin?.scrollIntoView({ block: "nearest", behavior: "instant" });
    } else if (previous && location.hash) {
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ behavior: "instant" });
    }
  }
}
function localMedia(path, type) {
  if (
    typeof path !== "string" ||
    !/^\/?[\p{L}\d_-][\p{L}\d_ ./-]*$/u.test(path) ||
    path.includes("..")
  )
    return "";
  if (
    !(
      type === "video" ? /\.(mp4|webm|mov)$/i : /\.(webp|jpe?g|png|avif)$/i
    ).test(path)
  )
    return "";
  return new URL(path, location.origin).href;
}
function portrait(art, i) {
  art.setAttribute("aria-hidden", "true");
  const fallback = () => {
    art.classList.add("monogram");
    art.textContent = i.name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  };
  if (i.studio && ["duos", "gala", "pairs"].includes(i.studio)) {
    art.classList.add("studio");
    const panels = i.studio === "gala" ? 3 : 2;
    art.style.setProperty("--portrait", "url(/album/" + i.studio + ".webp)");
    art.style.setProperty("--pos", (i.panel * 100) / (panels - 1) + "%");
    art.style.setProperty("--spread", panels * 100 + "%");
    return;
  }
  if (i.official) art.classList.add("official");
  const photo = localMedia(i.photo, "photo");
  if (!photo) return fallback();
  const img = new Image();
  img.alt = "";
  img.onerror = fallback;
  img.src = photo;
  art.append(img);
  const partner = localMedia(i.partner, "photo");
  if (partner) {
    const second = new Image();
    second.alt = "";
    second.onerror = () => {
      second.remove();
      art.classList.remove("duet");
    };
    second.src = partner;
    art.classList.add("duet");
    art.append(second);
  }
}
function ballotProgress(a) {
  const progress = vote.querySelector(".ballot-progress");
  const position = awards.indexOf(a) + 1;
  let label = `Номинация ${position} из ${awards.length}`;
  progress.replaceChildren();
  if (!me.closed) {
    let done = 0;
    for (const award of awards) {
      const voted = !!me.votes[award.id];
      if (voted) done += 1;
      const dot = document.createElement("i");
      dot.setAttribute("aria-hidden", "true");
      dot.classList.toggle("done", voted);
      dot.classList.toggle("current", award === a);
      progress.append(dot);
    }
    label += `. Голосов: ${done}`;
  }
  progress.setAttribute("aria-label", label);
  const count = document.createElement("span");
  count.textContent = `${position} / ${awards.length}`;
  progress.append(count);
}
function updateSelection(a) {
  ballotProgress(a);
  const current = me.votes[a.id];
  vote.querySelector(".status").textContent = !a.items.length
    ? "Номинанты появятся позже"
    : current
      ? "Голос учтён"
      : "Выбери одного номинанта";
  for (const card of vote.querySelectorAll(".card")) {
    const selected = card.dataset.choice === current;
    card.setAttribute("aria-pressed", selected);
    card.querySelector(".pick").textContent = selected
      ? "Твой выбор"
      : current
        ? "Изменить голос"
        : "Выбрать";
  }
}
function renderCategory(s, a) {
  const index = awards.indexOf(a);
  const previous = awards[index - 1];
  const next = awards[index + 1];
  const arrow = (category, direction, label) => {
    const attrs = `class="ballot-arrow ballot-arrow-${direction}" aria-label="${label}"`;
    return category
      ? `<a ${attrs} href="#vote-${category.id}" title="${label}"></a>`
      : `<button ${attrs} type="button" disabled></button>`;
  };
  s.innerHTML =
    '<a class="option ballot-back" href="#vote">' +
    icon("arrow-left") +
    'Все номинации</a><h2 tabindex="-1">' +
    a.title +
    '</h2><div class="ballot-navigation" role="group" aria-label="Переход между номинациями">' +
    arrow(previous, "prev", "Предыдущая номинация") +
    '<div class="ballot-progress" role="status"></div>' +
    arrow(next, "next", "Следующая номинация") +
    '</div><p class="status" role="status"></p><div class="grid"></div>' +
    (next
      ? '<a class="option ballot-next" href="#vote-' +
        next.id +
        '">Следующая номинация' +
        icon("arrow-right") +
        "</a>"
      : '<a class="option ballot-next" href="#vote">К списку номинаций' +
        icon("arrow-right") +
        "</a>");
  if (a.description) {
    const description = document.createElement("p");
    description.className = "category-description";
    description.textContent = a.description;
    s.querySelector("h2").after(description);
  }
  const grid = s.querySelector(".grid"),
    status = s.querySelector(".status");
  const count = (i) =>
    me.totals.find((t) => t.category === a.id && t.choice === i.id)?.n || 0;
  let items = a.items;
  if (me.closed) {
    ballotProgress(a);
    if (!me.published.includes(a.id)) {
      status.textContent =
        me.phase === "draft"
          ? "Голосование скоро откроется"
          : "Голосование закрыто. Ждём объявления победителя";
      return;
    }
    const top = Math.max(0, ...items.map(count));
    items = items.filter((i) => count(i) === top);
    status.textContent = !top
      ? "Нет голосов"
      : items.length > 1
        ? "Первое место разделили"
        : "Победитель 2026";
    grid.classList.add("winners");
    if (!top) return;
  }
  for (const i of items) {
    const tile = document.createElement("div"),
      b = document.createElement("button");
    tile.className = "nominee";
    b.className = "card";
    b.dataset.choice = i.id;
    b.innerHTML =
      '<span class="art"></span><span class="circle">' +
      icon("check") +
      "</span><b>" +
      i.name +
      "</b>" +
      (i.note ? "<small>" + i.note + "</small>" : "") +
      '<span class="pick">Результаты</span>';
    const art = b.querySelector(".art");
    if (i.studio) {
      portrait(art, i);
    } else if (!i.photo && (a.id === "meme" || a.id === "track")) {
      const pos = a.items.indexOf(i);
      art.classList.add(a.id === "track" ? "track-cover" : "meme-cover");
      art.style.setProperty("--x", ((pos % 4) * 100) / 3 + "%");
      art.style.setProperty("--y", pos < 4 ? "0%" : "100%");
    } else if (a.id === "style" && i.id === "nikita" && !i.photo) {
      art.classList.add("presenter");
      art.style.setProperty("--face", "76%");
    } else if ((a.id === "party" || a.id === "event") && !i.photo) {
      art.classList.add("media-placeholder");
      art.innerHTML = icon(a.id === "party" ? "play" : "clapperboard");
    } else portrait(art, i);
    if (i.head && i.photo && !i.studio && !i.official) {
      art.dataset.head = i.photo.split("/").pop().split(".")[0];
      art.style.setProperty("--head", i.head + "%");
    }
    if (i.photo && a.id === "track") art.classList.add("track-cover");
    b.onclick = () => (me.closed ? results(a, count) : choose(a, i, b));
    tile.append(b);
    if (!["pair","party","event"].includes(a.id)) album(tile, i, modal);
    attachPlayer(tile, a, i);
    const video = localMedia(i.video, "video");
    if (video || a.id === "party") {
      const preview = document.createElement("button");
      preview.className = "option view-video";
      preview.type = "button";
      const label = a.id === "ascend"
        ? "Смотреть ascend"
        : a.id === "hair" && i.id === "kirill"
          ? "Кружок со стрижкой"
          : video ? "Смотреть видео" : "Видео скоро";
      preview.innerHTML = icon("play") + label;
      preview.disabled = !video;
      preview.setAttribute("aria-label", `${label} · ${i.name}`);
      preview.onclick = () => {
        modal(
          i.name,
          '<video class="preview-video" controls playsinline preload="metadata"></video>',
        );
        const player = content.querySelector("video");
        player.muted = false;
        player.defaultMuted = false;
        const abort = new AbortController();
        const status = document.createElement("p");
        status.className = "video-status";
        status.setAttribute("role", "status");
        status.textContent = "Загружаем видео…";
        player.before(status);
        let blobUrl;
        const dispose = () => {
          abort.abort(); player.pause(); player.removeAttribute("src");
          player.load(); if (blobUrl) URL.revokeObjectURL(blobUrl);
        };
        dialog.addEventListener("close", dispose, { once: true });
        player.onerror = () => { if (!abort.signal.aborted) status.textContent = "Не удалось открыть видео. Попробуй ещё раз."; };
        (async () => {
          try {
            const response = await fetch(video, { signal: abort.signal });
            if (!response.ok) throw Error("Video unavailable");
            const blob = await response.blob();
            if (abort.signal.aborted || !dialog.open || !player.isConnected) return;
            blobUrl = URL.createObjectURL(blob);
            player.src = blobUrl;
            player.addEventListener("loadedmetadata", () => { status.remove(); }, { once: true });
            player.play().catch(() => {});
          } catch (e) {
            if (!abort.signal.aborted) status.textContent = "Не удалось загрузить видео. Попробуй ещё раз.";
          }
        })();
      };
      tile.append(preview);
    }
    grid.append(tile);
  }
  if (!me.closed) updateSelection(a);
}

function results(a, count) {
  const total = a.items.reduce((n, i) => n + count(i), 0);
  const rows = [...a.items]
    .sort((x, y) => count(y) - count(x))
    .map((i) => {
      const percent = ((count(i) * 100) / (total || 1)).toLocaleString("ru", {
        maximumFractionDigits: 2,
      });
      return (
        '<div class="result">' +
        i.name +
        "<br><small>" +
        count(i) +
        " из " +
        total +
        " · " +
        percent +
        '%</small><progress max="' +
        total +
        '" value="' +
        count(i) +
        '"></progress></div>'
      );
    });

  modal(
    "Результаты в номинации «" + a.title + "»",
    '<div class="board">' + rows.join("") + "</div>",
  );
  dialog.classList.add("scores");
  const sorted = [...a.items].sort((x, y) => count(y) - count(x));
  content.querySelectorAll(".result").forEach((r, n) => {
    const art = document.createElement("span");
    art.className = "art";
    portrait(art, sorted[n]);
    r.prepend(art);
    if (!document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
      r.animate([{opacity:0,transform:"translateY(12px)"},{opacity:1,transform:"none"}],{duration:300,delay:Math.min(n,5)*38,easing:"cubic-bezier(.23,1,.32,1)",fill:"backwards"});
      r.querySelector("progress")?.animate([{opacity:.45,transform:"scaleX(.08)"},{opacity:1,transform:"scaleX(1)"}],{duration:540,delay:Math.min(n,5)*38,easing:"cubic-bezier(.23,1,.32,1)",fill:"backwards"});
    }
  });
  const announced = awards.filter((a) => me.published.includes(a.id));
  if (announced.length > 1) {
    const next = document.createElement("button");
    next.className = "primary";
    next.textContent = "Дальше";
    next.onclick = () => {
      const nextAward =
        announced[(announced.indexOf(a) + 1) % announced.length];
      results(
        nextAward,
        (i) =>
          me.totals.find(
            (t) => t.category === nextAward.id && t.choice === i.id,
          )?.n || 0,
      );
    };
    content.append(next);
  }
}
function choose(a, i, b) {
  const data = { category: a.id, choice: i.id };
  if (!me.logged) return login(data);
  if (!me.invited) return redeem(data);
  if (me.closed) return;
  const current = me.votes[a.id];
  if (i.id === current)
    return modal(
      "Голос учтён",
      "<p>" + i.name + "</p>Чтобы изменить голос, выбери другого номинанта.",
    );
  modal(
    current ? "Изменить голос?" : "Подтверди голос",
    "<p>" +
      a.title +
      "</p><h3>" +
      i.name +
      '</h3><button class="primary">' +
      (current ? "Заменить голос" : "Отдать голос") +
      '</button><button class="option">Отмена</button>',
  );
  content.lastElementChild.onclick = () => dialog.close();
  content.querySelector(".primary").onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = "Сохраняем…";
    try {
      await request("/api/vote", data);
      me.votes[a.id] = i.id;
      if (displayed === a && !me.closed) {
        updateSelection(a);
        if (e.target.isConnected && dialog.open) {
          dialog.close();
          b.focus({ preventScroll: true });
        }
      } else if (!displayed) {
        vote.replaceChildren();
        routeBallot();
      }
      if (b?.isConnected && !document.documentElement.classList.contains("still") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        b.classList.remove("vote-confirmed");
        void b.offsetWidth;
        b.classList.add("vote-confirmed");
        setTimeout(() => b.classList.remove("vote-confirmed"), 500);
        document.dispatchEvent(new CustomEvent("award:confirmed",{detail:{card:b}}));
      }
      toast("Голос учтён");
    } catch (err) {
      if (err.message === "429") {
        modal("Подожди минуту", "Слишком много изменений подряд. Предыдущий голос сохранён.");
        return;
      }
      if (err.message === "401") {
        me.logged = false;
        return login(data);
      }
      modal(
        "Голос не сохранён",
        '<p>Обнови страницу и проверь, открыто ли голосование.</p><button class="option">Обновить</button>',
      );
      content.lastChild.onclick = () => location.reload();
    }
  };
}
async function telegramReturn() {
  const approval = /^#telegram-approve=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  const code = /^#telegram-login=([0-9A-F]{10})$/.exec(location.hash);
  if (!approval && !code) return;
  history.replaceState(null, "", "/#vote");
  try {
    if (approval) {
      await request("/api/telegram/approve", { ticket: approval[1] });
      const state = await request("/api/telegram/finish", {}).catch(() => null);
      return state?.ok ? "signed-in" : "confirmed";
    }
    await request("/api/telegram/finish", { code: code[1] });
    return "signed-in";
  } catch {
    return "failed";
  }
}
function showTelegramReturn(result) {
  if (result === "confirmed")
    modal("Вход подтверждён", "Вернись к вкладке, из которой начал вход. Она откроет твой профиль автоматически.");
  else if (result === "failed")
    modal("Не удалось подтвердить вход", "Вернись к исходной вкладке и начни вход снова или введи код из сообщения бота.");
}
try {
  const telegramResult = await telegramReturn();
  [awards, me] = await Promise.all([
    request("/awards.json"),
    request("/api/me"),
  ]);
  const attempt = JSON.parse(sessionStorage.getItem(telegramAttemptKey) || "null");
  const waitingForTelegram = !me.logged && me.telegramBot && attempt?.expires > Date.now();
  const pending = JSON.parse(sessionStorage.getItem("pending") || "null");
  if (!waitingForTelegram) {
    sessionStorage.removeItem(telegramAttemptKey);
    sessionStorage.removeItem("pending");
  }
  const a =
    me.logged && pending && awards.find((x) => x.id === pending.category);
  const i = a && a.items.find((x) => x.id === pending.choice);
  const failed = location.search.includes("error=login");
  if (location.search || i)
    history.replaceState(null, "", "/" + (i ? "#vote-" + a.id : location.hash));
  render();
  if (location.hash === "#recap" && !$("#recap").hidden)
    $("#recap").scrollIntoView({ behavior: "instant" });
  entrance();
  window.addEventListener("hashchange", async () => {
    const result = await telegramReturn();
    if (result === "signed-in") return reloadAfterTelegram();
    if (dialog.open) dialog.close();
    routeBallot();
    showTelegramReturn(result);
  });
  if (!me.logged && (telegramResult === "confirmed" || telegramResult === "failed"))
    showTelegramReturn(telegramResult);
  else if (waitingForTelegram)
    showTelegramWaiting(attempt);
  else if (failed)
    modal(
      "Не удалось войти",
      "Закрой окно и попробуй ещё раз или выбери другой способ входа.",
    );
  else if (i && !me.closed) {
    const card = [...vote.querySelectorAll(".card")].find(
      (b) => b.dataset.choice === i.id,
    );
    card.scrollIntoView({ block: "center", behavior: "instant" });
    card.focus({ preventScroll: true });
    choose(a, i, card);
  }
} catch {
  vote.innerHTML =
    'Не удалось загрузить голосование. <button class="option">Повторить</button>';
  vote.querySelector("button").onclick = () => location.reload();
}
function redeem(data) {
  modal(
    "Приглашение",
    '<p>Введи одноразовый код от организатора. Он привяжется к этому аккаунту.</p><form><input aria-label="Код приглашения" required maxlength="32"><button class="option">Продолжить</button><p role="status"></p></form>',
  );
  const form = content.querySelector("form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    form.querySelector("button").disabled = true;
    try {
      await request("/api/redeem", { code: form.querySelector("input").value });
      if (data) sessionStorage.setItem("pending", JSON.stringify(data));
      location.reload();
    } catch (error) {
      form.querySelector("p").textContent = error.message === "429"
        ? "Слишком много попыток. Подожди минуту."
        : "Код не принят. Проверь его или войди в уже привязанный аккаунт.";
      form.querySelector("button").disabled = false;
    }
  };
}
