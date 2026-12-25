import { icon } from "./event.js";
// Only keep the selected files in memory for the current page.
const files = new Map();
let active;
function stop() {
  active?.pause();
  active = null;
}
window.addEventListener("pagehide", stop);
window.addEventListener("hashchange", stop);
document.addEventListener(
  "play",
  (event) => {
    if (event.target.paused) return;
    if (event.target !== active) stop();
    if (event.target.matches("local-track audio")) active = event.target;
  },
  true,
);

class LocalTrack extends HTMLElement {
  connectedCallback() {
    this.originalCover = this.parentElement.querySelector(".track-cover img");
    const audio = this.querySelector("audio");
    const input = this.querySelector("input");
    const button = this.querySelector("button");
    const status = this.querySelector("small");
    if (this.source) {
      const seek = this.querySelector("input[type=range]");
      const time = this.querySelector("time");
      const format = (t) =>
        Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
      const label = () => {
        const action = audio.paused ? "Слушать" : "Пауза";
        button.innerHTML = icon(audio.paused ? "play" : "pause") + action;
        button.setAttribute("aria-label", action + " · " + this.titleText);
      };
      const sync = () => {
        if (!Number.isFinite(audio.duration)) return;
        seek.disabled = false;
        seek.max = audio.duration;
        seek.value = audio.currentTime;
        time.textContent =
          format(audio.currentTime) + " / " + format(audio.duration);
        seek.setAttribute("aria-valuetext", time.textContent);
      };
      seek.oninput = () => {
        audio.currentTime = Number(seek.value);
        sync();
      };
      audio.ontimeupdate = audio.onloadedmetadata = sync;
      audio.onplay = audio.onpause = label;
      audio.onerror = () => {
        status.textContent = "Не удалось загрузить трек. Попробуй ещё раз.";
        this.release();
        label();
      };
      label();
      this.abort = new AbortController();
      const signal = this.abort.signal;
      time.textContent = "0:00";
      seek.disabled = true;
      button.onclick = async () => {
        if (!audio.paused) return audio.pause();
        status.textContent = "";
        try {
          stop();
          active = audio;
          if (!this.url) {
            button.disabled = true;
            button.textContent = "Загрузка…";
            const response = await fetch(this.source, { signal, cache: "no-cache" });
            if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw Error();
            const blob = await response.blob();
            if (signal.aborted) return;
            this.url = URL.createObjectURL(blob);
            audio.src = this.url;
          }
          if (active === audio) await audio.play();
        } catch (e) {
          if (e.name !== "AbortError")
            status.textContent = "Не удалось включить трек. Попробуй ещё раз.";
        } finally {
          button.disabled = false;
          label();
        }
      };
      return;
    }
    const show = () => {
      const file = files.get(this.dataset.track);
      if (!file) return;
      this.release();
      this.url = URL.createObjectURL(file);
      audio.src = this.url;
      const artwork = this.parentElement.querySelector(".track-cover");
      const current = this.url;
      if (artwork && window.jsmediatags) {
        window.jsmediatags.read(file, {
          onSuccess: ({ tags }) => {
            if (!this.isConnected || current !== this.url) return;
            const cover = tags.picture;
            if (
              !cover?.data?.length ||
              cover.data.length > 10_000_000 ||
              !["image/jpeg", "image/png", "image/webp"].includes(cover.format)
            )
              return;
            const image = new Image();
            image.alt = "";
            this.cover = URL.createObjectURL(
              new Blob([new Uint8Array(cover.data)], { type: cover.format }),
            );
            image.onload = () => {
              if (this.isConnected && current === this.url)
                artwork.replaceChildren(image);
            };
            image.src = this.cover;
          },
          onError: () => {},
        });
      }
      audio.hidden = false;
      status.textContent = file.name;
      button.textContent = "Заменить аудио";
      button.setAttribute(
        "aria-label",
        button.textContent + " для «" + this.titleText + "»",
      );
    };
    button.onclick = () => input.click();
    input.onchange = () => {
      if (!input.files.length) return;
      files.set(this.dataset.track, input.files[0]);
      input.value = "";
      show();
    };
    audio.onerror = () => {
      status.textContent = "Не удалось открыть аудио. Выберите другой файл.";
      audio.hidden = true;
    };
    show();
  }

  release() {
    if (this.cover) {
      URL.revokeObjectURL(this.cover);
      this.cover = null;
      this.parentElement
        ?.querySelector(".track-cover")
        ?.replaceChildren(...(this.originalCover ? [this.originalCover] : []));
    }
    if (!this.url && !this.source) return;
    const audio = this.querySelector("audio");
    if (active === audio) stop();
    audio.removeAttribute("src");
    audio.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }

  disconnectedCallback() {
    this.abort?.abort();
    this.release();
  }
}
customElements.define("local-track", LocalTrack);

export function attachPlayer(tile, a, i) {
  const track = a.id === "zavoz" && i.id === "andrey-easter" ? "double" : i.id;
  if (a.id !== "track" && !i.audio) return;
  const player = document.createElement("local-track");
  player.dataset.track = track;
  player.titleText = i.name;
  player.innerHTML = `
    <input hidden type="file" accept="audio/*">
    <button class="option" type="button">Выбрать аудио</button>
    <small role="status"></small>
    <audio hidden controls preload="metadata"></audio>`;
  player
    .querySelector("button")
    .setAttribute("aria-label", "Выбрать аудио для «" + i.name + "»");
  player.querySelector("audio").setAttribute("aria-label", i.name);
  if (i.audio === "/audio/" + track + ".mp3" && /^[a-z]+$/.test(track)) {
    player.source = i.audio;
    player.querySelector("input").remove();
    player.querySelector("audio").preload = "metadata";
    player
      .querySelector("button")
      .insertAdjacentHTML(
        "afterend",
        '<div class="scrub"><input type="range" min="0" step="0.1" value="0" disabled aria-label="Позиция трека"><time></time></div>',
      );
  }
  tile.append(player);
}
