import { unpack } from "./package.js";
import { openFilm } from "../film/package.js";

const gate = document.querySelector("#gate");
const emblem = document.querySelector("#waiting svg").cloneNode(true);
emblem.querySelector("linearGradient").id = "gate-stone";
emblem.querySelector("path").setAttribute("fill", "url(#gate-stone)");
gate.querySelector(".emblem").append(emblem);
const status = gate.querySelector("p");
const picker = gate.querySelector("input");
const action = gate.querySelector("button");
const progress = gate.querySelector("progress");
const worker = navigator.serviceWorker;
let assets;
const supported = worker && crypto.subtle && window.DecompressionStream;
const fragment = location.hash.slice(1);
if (fragment)
  history.replaceState(null, "", location.pathname + location.search);

function promptForKey(
  message,
  label = "Выбрать ключ",
  callback = () => picker.click(),
) {
  progress.hidden = true;
  status.textContent = message;
  action.textContent = label;
  action.onclick = callback;
  action.hidden = false;
}
async function read(path) {
  const response = await fetch(path, {
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw Error("load");
  return response.arrayBuffer();
}
async function control() {
  const url = new URL("room-worker.js", import.meta.url);
  await worker.register(url, { scope: "/screen/", updateViaCache: "none" });
  if (worker.controller?.scriptURL === url.href) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.removeEventListener("controllerchange", check);
      reject(Error("control"));
    }, 12000);
    function check() {
      if (worker.controller?.scriptURL !== url.href) return;
      clearTimeout(timer);
      worker.removeEventListener("controllerchange", check);
      resolve();
    }
    worker.addEventListener("controllerchange", check);
    check();
  });
}

async function load(ticket) {
  action.hidden = true;
  progress.hidden = false;
  progress.value = 0;
  status.textContent = "Открываем церемонию…";
  try {
    const files = await unpack(
      ticket,
      (name) => read("/screen/" + name),
      (p) => (progress.value = p * 20),
    );
    await control();
    status.textContent = "Готовим фильм для непрерывного показа…";
    const filmKey = await files.get("film-ticket.mogg").arrayBuffer();
    files.delete("film-ticket.mogg");
    const buffers = await openFilm(
      filmKey,
      (name) => read("/film/" + name),
      (p) => (progress.value = 20 + p * 80),
    );
    files.set("finale.mp4", new Blob(buffers, { type: "video/mp4" }));
    assets = files;
    status.textContent = "Готовим сцену…";
    await new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "/private/show.css";
      css.onerror = reject;
      css.onload = resolve;
      document.head.append(css);
    });
    await import("/private/show.js");
    gate.remove();
    document.body.classList.remove("locked");
  } catch (err) {
    if (assets)
      return promptForKey("Не удалось запустить сцену. Открой ссылку заново.");
    if (err.message === "ticket")
      return promptForKey(
        "Ключ не подошёл. Для церемонии нужен отдельный ключ.",
      );
    promptForKey(
      "Не удалось загрузить показ. Проверь сеть и открой страницу в обычном окне браузера.",
      "Повторить",
      () => load(ticket),
    );
  }
}

if (!supported) {
  status.textContent =
    "Открой показ в современном браузере по HTTPS или на этом компьютере через localhost.";
} else {
  // Only this window answers requests for its own unlocked assets.
  worker.addEventListener("message", (event) => {
    if (event.source !== worker.controller || event.data?.type !== "asset")
      return;
    event.ports[0]?.postMessage(assets?.get(event.data.name) ?? null);
  });
  picker.onchange = async () => {
    const input = picker.files[0];
    picker.value = "";
    if (!input) return;
    if (input.size !== 32)
      return promptForKey("Выбери ключ церемонии в формате .mogg");
    try {
      await load(await input.arrayBuffer());
    } catch {
      promptForKey("Не удалось прочитать ключ.");
    }
  };
  if (/^[\w-]{43}$/.test(fragment)) {
    const bytes = atob(
      fragment.replaceAll("-", "+").replaceAll("_", "/") + "=",
    );
    load(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
  } else promptForKey(status.textContent);
}
