const root = document.querySelector("#recap");
if (document.body.hasAttribute("data-local-roll")) load();
async function load() {
  try {
    const res = await fetch("/recap.json");
    if (!res.ok) throw Error();
    const slides = await res.json();
    if (!slides.length) return;
    root.hidden = false;
    if (!document.querySelector('#memories a[href="#recap"]'))
      document
        .querySelector("#memories")
        .insertAdjacentHTML(
          "beforeend",
          '<a href="#recap" class="recap-link">Итоги года ↓</a>',
        );
    document
      .querySelectorAll('[href="#recap"]')
      .forEach((a) => (a.hidden = false));
    root.innerHTML = `<h2>Итоги года</h2><p>Могг · 3 марта — 23 декабря 2026</p>
 <div class="timeline" aria-hidden="true">${slides.map(() => "<i></i>").join("")}</div><div class="year-stage" role="group" aria-label="Истории чата" aria-roledescription="Карусель" tabindex="0">
 <div class="year-media"></div>
 <div class="year-copy" aria-live="polite" aria-atomic="true"><h3></h3><strong></strong><b></b><p></p></div></div>
 <div class="year-controls"><button aria-label="Предыдущая история"></button><span></span><button aria-label="Следующая история"></button></div>
 <details><summary>Как считали</summary><p>Взяли обычные сообщения чата за доступный период по московскому времени. Служебные записи исключили. Пересылки и боты входят в общий счёт. Авторы сгруппированы по именам в экспорте. Для слов не учитывали регистр, лишние пробелы и пересылки. Для фото и видео считали отдельные сообщения с полностью совпадающими файлами. У 33 видео нет ссылки на сообщение, их пропустили.</p></details>`;
    const get = (q) => root.querySelector(q),
      media = get(".year-media"),
      stage = get(".year-stage");
    let index = 0,
      x,
      y;
    function render(n) {
      const last = index;
      index = (n + slides.length) % slides.length;
      const d = slides[index];
      root
        .querySelectorAll(".timeline i")
        .forEach((el, i) => el.classList.toggle("lit", i <= index));
      root.style.setProperty(
        "--wash",
        ["#125398", "#4a3199", "#155677", "#872852", "#184b9d"][index % 5],
      );
      get(".year-copy strong").classList.toggle("long", d.number.length > 6);
      media.querySelector("video")?.pause();
      media.replaceChildren();
      for (const [q, k] of [
        ["h3", "title"],
        ["strong", "number"],
        ["b", "line"],
        [".year-copy p", "story"],
      ])
        get(q).textContent = d[k];
      get(".year-controls span").textContent =
        String(index + 1).padStart(2, "0") + " / " + slides.length;
      const url = (id) => "/album/" + id + ".webp";
      if (Array.isArray(d.art)) {
        const player = document.createElement("video"),
          strip = document.createElement("div");
        player.controls = true;
        player.playsInline = true;
        player.muted = true;
        player.preload = "none";
        player.setAttribute("aria-label", "Фрагмент видео");
        media.append(player, strip);
        let current = -1;
        function select(j) {
          player.pause();
          current = j;
          player.poster = url(d.art[j]);
          player.src = "/album/" + d.art[j] + ".mp4";
          strip
            .querySelectorAll("button")
            .forEach((b, i) => b.setAttribute("aria-pressed", j === i));
        }
        d.art.forEach((id, i) => {
          const btn = document.createElement("button");
          btn.setAttribute("aria-label", "Ролик " + (i + 1));
          const img = new Image();
          img.src = url(id);
          img.alt = "";
          btn.append(img);
          btn.onclick = () => {
            if (current !== i) select(i);
            player.play().catch(() => {});
          };
          strip.append(btn);
        });
        select(0);
      } else {
        const img = new Image();
        img.src = url(d.art);
        img.alt =
          d.art === "579"
            ? "Селфи в зеркале, которое отправили шесть раз подряд"
            : "";
        img.onerror = () => img.remove();
        media.append(img);
        if (d.art === "friend5") {
          const caption = document.createElement("small");
          caption.textContent = "В кадре — Арина";
          media.append(caption);
        }
      }
      if (
        !document.documentElement.classList.contains("still") &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const dir = n < 0 || n < last ? -1 : 1;
        stage.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        media.animate(
          [
            {
              opacity: 0,
              transform:
                "perspective(1000px) translateX(" + dir * 32 + "px) rotateY(" + dir * 20 + "deg) translateZ(-45px)",
            },
            { opacity: 1, transform: "none" },
          ],
          { duration: 510, easing: "cubic-bezier(.23,1,.32,1)" },
        );
        get(".year-copy").animate(
          [
            { opacity: 0, transform: "translateY(15px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 320, easing: "ease-out" },
        );
      }
    }
    get(".year-controls button:first-child").onclick = () => render(index - 1);
    get(".year-controls button:last-child").onclick = () => render(index + 1);
    root.onkeydown = (e) => {
      if (
        e.target.tagName === "VIDEO" ||
        !["ArrowRight", "ArrowLeft"].includes(e.key)
      )
        return;
      e.preventDefault();
      render(index + (e.key === "ArrowRight" ? 1 : -1));
    };
    stage.ontouchstart = (e) => {
      x = e.touches[0].clientX;
      y = e.touches[0].clientY;
    };
    stage.ontouchend = (e) => {
      if (e.target.tagName === "VIDEO") return;
      const dx = e.changedTouches[0].clientX - x;
      if (
        Math.abs(dx) >
        Math.max(50, Math.abs(e.changedTouches[0].clientY - y) * 1.4)
      )
        render(index + (dx < 0 ? 1 : -1));
    };
    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) media.querySelector("video")?.pause();
    }).observe(root);
    render(0);
    if (location.hash === "#recap")
      root.scrollIntoView({ behavior: "instant" });
  } catch {
    root.hidden = false;
    root.innerHTML =
      '<p>Не удалось загрузить итоги года.</p><button class="option">Повторить</button>';
    root.querySelector("button").onclick = load;
  }
}
