export const icon = (id) =>
  '<svg aria-hidden="true" class="icon"><use href="/icons.svg#' +
  id +
  '"/></svg>';
const reduced = matchMedia("(prefers-reduced-motion:reduce)");
const $ = (s) => document.querySelector(s);
export function motion() {
  const btn = $("#motion"),
    scene = $(".scene");
  let paused = localStorage.getItem("still") === "1";
  function update() {
    document.documentElement.classList.toggle(
      "still",
      paused || reduced.matches,
    );
    btn.hidden = reduced.matches;
    btn.setAttribute(
      "aria-label",
      paused ? "Включить анимацию" : "Остановить анимацию",
    );
    btn.innerHTML = icon(paused ? "play" : "pause");
    if (paused || reduced.matches) {
      scene.style.setProperty("--offset", "0px");
      scene.style.setProperty("--tilt", "0deg");
      window.gsap?.globalTimeline.getChildren().forEach((t) => t.progress(1));
    }
  }
  update();
  reduced.addEventListener("change", update);
  btn.onclick = () => {
    paused = !paused;
    localStorage.setItem("still", +paused);
    update();
  };
  if (!paused && !reduced.matches && !location.hash && window.gsap) {
    gsap
      .timeline({
        defaults: { ease: "power3.out", clearProps: "opacity,transform" },
      })
      .from(".scene", { opacity: 0.25, duration: 1.05 })
      .from(".intro h1 span", { y: 35, opacity: 0, duration: 0.72 }, 0.12)
      .from(
        ".intro em,.year",
        { opacity: 0, y: 15, stagger: 0.09, duration: 0.52 },
        0.34,
      )
      .fromTo(
        ".flare",
        { opacity: 0, scale: 0.3, rotation: -40 },
        { opacity: 1, scale: 1.4, rotation: 0, duration: 0.45 },
        0.2,
      )
      .to(
        ".flare",
        { opacity: 0, scale: 0, rotation: 45, duration: 0.58 },
        0.65,
      );
  }
  if (matchMedia("(pointer:fine)").matches)
    $(".hero").addEventListener("pointermove", (e) => {
      if (paused || reduced.matches) return;
      const fraction = e.clientX / innerWidth - 0.5;
      scene.style.setProperty("--offset", fraction * 38 + "px");
      scene.style.setProperty("--tilt", fraction * 15 + "deg");
    });
}
export function entrance() {
  if (
    reduced.matches ||
    !window.gsap ||
    document.documentElement.classList.contains("still")
  )
    return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          if (
            reduced.matches ||
            document.documentElement.classList.contains("still")
          )
            continue;
          const winners = entry.target.classList.contains("winners");
          gsap.from(
            entry.target.matches(".grid")
              ? entry.target.children
              : entry.target,
            {
              opacity: 0,
              y: winners ? 42 : 24,
              stagger: 0.065,
              duration: winners ? 1.1 : 0.4,
              ease: "power3.out",
              clearProps: "opacity,transform",
            },
          );
        }
    },
    { threshold: 0.09 },
  );
  document
    .querySelectorAll(".story,.grid,#faq details")
    .forEach((el) => observer.observe(el));
}
const states = {
  draft: "Скоро открытие",
  open: "Голосование открыто",
  closed: "Голосование закрыто",
};
export async function adminPanel(ctx) {
  const { modal, request, awards, content, dialog } = ctx;
  modal(ctx.organizer ? "Панель организатора" : "Результаты голосования", "<p>Получаем данные…</p>");
  dialog.classList.add("admin");
  const loading = content.firstElementChild;
  let state;
  try {
    state = await request("/api/admin");
  } catch {
    if (dialog.open && content.firstElementChild === loading)
      content.textContent = "Не удалось загрузить панель. Проверь вход через Telegram.";
    return;
  }
  if (!dialog.open || content.firstElementChild !== loading) return;
  const { participants, phase, published, totals, canManage } = state;
  content.replaceChildren();
  function node(tag, text, cls, parent = content) {
    const el = document.createElement(tag);
    el.className = cls || "";
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(parent, title, id, action) {
    const b = node("button", title, "option", parent);
    b.insertAdjacentHTML("afterbegin", icon(id));
    b.onclick = action;
    return b;
  }
  node(
    "p",
    states[phase] +
      " · Участников — " +
      participants +
      " · Объявлено — " +
      published.length +
      " из " +
      awards.length,
  );
  const controls = node("div", "", "tools");
  if (canManage) {
    const show = node("a", "Экран вручения", "showlink");
    show.href = "/show";
    show.target = "_blank";
    show.rel = "noopener";
    show.insertAdjacentHTML("afterbegin", icon("presentation"));
  }
  button(controls, "Обновить", "refresh-cw", () => adminPanel(ctx));
  const rows = [["Номинация", "Вариант", "Голоса", "Всего", "Доля, %"]];
  button(controls, "Скачать CSV", "download", () => {
    const file = rows
      .map((row) =>
        row
          .map(
            (x) =>
              '"' +
              String(x)
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF" + file], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "youtubers-2026.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  function confirmAction(title, command, category) {
    modal(
      title,
      command === "publish"
        ? "<p>Результаты станут видны всем. После публикации голосование уже нельзя открыть.</p>"
        : "<p>Изменение вступит в силу сразу для всех участников.</p>",
    );
    const confirm = button(content, "Подтвердить", "check", async () => {
      confirm.disabled = true;
      try {
        await request("/api/admin", { command, category, previous: phase });
        location.reload();
      } catch {
        modal(
          "Проверь статус",
          "<p>Обнови данные перед повторной попыткой.</p>",
        );
        button(content, "Обновить", "refresh-cw", () => adminPanel(ctx));
      }
    });
    button(content, "Отмена", "x", () => adminPanel(ctx));
  }
  if (canManage && !published.length) {
    const open = phase === "open";
    button(
      controls,
      open ? "Закрыть голосование" : "Открыть голосование",
      open ? "lock-keyhole" : "unlock-keyhole",
      () =>
        confirmAction(
          open ? "Закрыть голосование?" : "Открыть голосование?",
          open ? "closed" : "open",
        ),
    );
  }
  if (
    canManage &&
    phase === "closed" &&
    awards.length > 1 &&
    published.length < awards.length
  )
    button(controls, "Объявить всех", "trophy", () =>
      confirmAction("Объявить всех?", "publish", "*"),
    );
  if (canManage && state.invites)
    button(controls, "Создать приглашение", "ticket", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const { code } = await request("/api/admin", { command: "invite" });
        node("p", "Одноразовый код — " + code, "code", controls);
      } catch {
        node("p", "Код не создан", null, controls);
      } finally {
        b.disabled = false;
      }
    });
  for (const a of awards) {
    const block = node("section", "", "summary");
    node("h3", a.title, null, block);
    const count = (i) =>
      totals.find((t) => t.category === a.id && t.choice === i.id)?.n || 0;
    const sum = a.items.reduce((n, i) => n + count(i), 0);
    const top = Math.max(...a.items.map(count));
    const leaders = a.items.filter(i => count(i) === top).map(i => i.name);
    const title = leaders.length > 1 ? "Ничья" : "Лидирует";
    node("p", sum ? title + " — " + leaders.join(", ") : "Пока нет голосов", "leaders", block);
    for (const i of [...a.items].sort((x, y) => count(y) - count(x))) {
      const n = count(i),
        pct = sum ? Math.round((n * 10000) / sum) / 100 : 0;
      rows.push([a.title, i.name, n, sum, pct]);
      const line = node("div", i.name, "line", block);
      node("strong", n + " · " + pct + "%", null, line);
      const bar = node("progress", "", "", block);
      bar.max = sum || 1;
      bar.value = n;
    }
    if (published.includes(a.id)) node("p", "Итоги опубликованы", null, block);
    else if (canManage && phase === "closed")
      button(block, "Объявить результат", "eye", () =>
        confirmAction("Объявить «" + a.title + "»?", "publish", a.id),
      );
  }
}
