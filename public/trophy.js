import { icon } from "./event.js";

export function setTrophyArt(element, award, index) {
  if (award.trophy) {
    element.style.backgroundImage = `url("${award.trophy}")`;
    element.style.backgroundPosition = "center";
    element.style.backgroundSize = "contain";
    element.style.backgroundRepeat = "no-repeat";
    return;
  }
  element.style.setProperty("--x", ((index % 4) * 100) / 3 + "%");
  element.style.setProperty("--y", index < 4 ? "0%" : "100%");
}

export function mountTrophies(section, awards, previousId) {
  const list = section.querySelector(".category-list");
  const links = [...list.querySelectorAll(".category")];
  const total = links.length;
  if (!total || list.querySelector(".statue")) return;

  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "Номинации");
  list.setAttribute("aria-roledescription", "карусель");
  const count = document.createElement("p");
  count.className = "trophy-count";
  count.setAttribute("role", "status");
  count.setAttribute("aria-atomic", "true");
  list.after(count);
  let current = Math.max(
    0,
    links.findIndex((link) => link.hash === "#vote-" + previousId),
  );

  function center(index) {
    const followFocus = links.includes(document.activeElement);
    current = (index + total) % total;
    links.forEach((link, i) => {
      let slot = (i - current + total) % total;
      if (slot > total / 2) slot -= total;
      link.dataset.slot = Math.abs(slot) > 2 ? "away" : String(slot);
      link.tabIndex = slot === 0 ? 0 : -1;
      link.inert = Math.abs(slot) > 1;
    });
    const active = links[current];
    const trophy = active.querySelector(".statue");
    trophy?.getAnimations().forEach((animation) => animation.cancel());
    if (trophy && !document.documentElement.classList.contains("still") &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      trophy.animate(
        [{ opacity: .78 }, { opacity: 1 }],
        { duration: 320, easing: "cubic-bezier(.23,1,.32,1)" },
      );
    }
    if (followFocus) active.focus({ preventScroll: true });
    const title = active.querySelector("b").textContent;
    count.setAttribute(
      "aria-label",
      title + ", " + (current + 1) + " из " + total,
    );
    count.textContent =
      String(current + 1).padStart(2, "0") +
      " / " +
      String(total).padStart(2, "0");
  }

  links.forEach((link, i) => {
    const statue = link.querySelector(".crest");
    statue.replaceChildren();
    statue.className = "statue";
    statue.setAttribute("aria-hidden", "true");
    setTrophyArt(statue, awards[i], i);
    link.querySelector(":scope > svg")?.remove();
    const action = document.createElement("span");
    action.className = "primary";
    action.textContent = "Открыть";
    link.append(action);
    link.addEventListener("click", (event) => {
      if (i === current || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      event.preventDefault();
      center(i);
    });
  });
  center(current);
  if (total === 1) return;

  function control(direction, label, symbol, step) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "trophy-" + direction;
    button.setAttribute("aria-label", label);
    button.innerHTML = icon(symbol);
    button.addEventListener("click", () => center(current + step));
    return button;
  }
  list.prepend(control("prev", "Предыдущая номинация", "chevron-left", -1));
  list.append(control("next", "Следующая номинация", "chevron-right", 1));
  list.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    center(current + (event.key === "ArrowRight" ? 1 : -1));
  });

  let start;
  list.addEventListener(
    "touchstart",
    (event) => {
      start = event.touches.length === 1 ? event.touches[0] : null;
    },
    { passive: true },
  );
  list.addEventListener("touchcancel", () => {
    start = null;
  });
  list.addEventListener(
    "touchend",
    (event) => {
      if (!start) return;
      const end = event.changedTouches[0];
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (event.cancelable) event.preventDefault();
      center(current + (dx < 0 ? 1 : -1));
    },
    { passive: false },
  );
}
