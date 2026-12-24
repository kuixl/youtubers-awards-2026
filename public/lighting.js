const portraits = document.querySelector(".scene > .portraits");
if (portraits) {
  const rig = document.createElement("div");
  rig.className = "backlights";
  rig.setAttribute("aria-hidden", "true");
  for (const side of ["left", "right"]) {
    const lamp = document.createElement("div");
    lamp.className = "spot-" + side;
    rig.append(lamp);
  }
  portraits.before(rig);

  let visible = true;
  const sync = () =>
    rig.toggleAttribute("data-paused", !visible || document.hidden);
  document.addEventListener("visibilitychange", sync);
  sync();
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(rig);
}
