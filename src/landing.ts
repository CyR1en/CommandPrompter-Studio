import { drawIsland } from "./island";
import { createSky } from "./sky";

// A link from the plugin can also land in an already-open tab. Keep the token
// in the fragment until the editor consumes it and shows the consent dialog.
function followInvitation() {
  if (location.hash.startsWith("#live=")) {
    location.replace("/studio/" + location.search + location.hash);
  }
}
followInvitation();
window.addEventListener("hashchange", followInvitation);

const trigger = document.querySelector<HTMLButtonElement>("#tutorial")!;
const tutorialStatus = document.getElementById("tutorial-status")!;
trigger.addEventListener("click", async () => {
  if (trigger.ariaBusy === "true") return;
  trigger.ariaBusy = "true";
  tutorialStatus.textContent = "Opening tutorial…";
  try {
    const { openTutorial } = await import("./homeTutorial");
    openTutorial(trigger);
    tutorialStatus.textContent = "";
  } catch {
    tutorialStatus.textContent = "Couldn’t load the tutorial. Refresh the page to try again.";
  } finally {
    trigger.ariaBusy = "false";
  }
});

const art = document.querySelector<HTMLImageElement>(".island")!;
if (art.complete) startIsland();
else art.addEventListener("load", startIsland, { once: true });

function startIsland() {
  if (art.naturalWidth !== 1774 || art.naturalHeight !== 887) return;
  const canvas = document.querySelector<HTMLCanvasElement>(".island-art canvas")!;
  const skyCanvas = document.querySelector<HTMLCanvasElement>(".island-sky")!;
  const ctx = canvas.getContext("2d");
  const backdrop = skyCanvas.getContext("2d");
  if (!ctx || !backdrop) return;
  const sky = createSky(backdrop, art);

  const landing = document.querySelector<HTMLElement>(".landing")!;
  const toggle = document.querySelector<HTMLButtonElement>(".island-motion")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  type Playback = "playing" | "paused" | "interrupted";
  let playback: Playback = reduced.matches ? "interrupted" : "playing";
  let visible = false;
  let request = 0;
  let last = 0;
  let time = 0;
  let tapped = -2;

  const frame = (now: number) => {
    if (!last || now - last >= 1000 / 60 - 1) {
      const dt = last ? Math.min(now - last, 100) / 1000 : 0;
      time += dt;
      last = now;
      const age = (time - tapped) / 1.4;
      const pulse = age < 1 ? Math.sin(Math.PI * Math.sqrt(age)) ** 2 : 0;
      drawIsland(ctx, art, time, sky.draw(time, dt), pulse);
    }
    request = requestAnimationFrame(frame);
  };

  function sync() {
    cancelAnimationFrame(request);
    sky.release();
    last = 0;
    if (playback === "playing" && visible && !document.hidden && landing.ariaHidden !== "true") {
      request = requestAnimationFrame(frame);
    }
  }

  function setPlayback(value: Playback) {
    playback = value;
    const playing = playback === "playing";
    toggle.title = toggle.ariaLabel = playing ? "Pause island animation" : "Play island animation";
    toggle
      .querySelector("path")!
      .setAttribute("d", playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4 2l10 6-10 6z");
    sync();
  }

  const layout = new ResizeObserver(() => {
    sky.resize(canvas);
    sky.draw(time, 0);
  });
  layout.observe(canvas);
  layout.observe(skyCanvas);
  function point(event: PointerEvent) {
    if (playback === "playing") sky.point(event);
  }
  skyCanvas.addEventListener("pointerdown", point, { passive: true });
  skyCanvas.addEventListener("pointermove", point, { passive: true });
  skyCanvas.addEventListener("pointerleave", sky.release);
  skyCanvas.addEventListener("pointercancel", sky.release);
  // A completed tap wakes the cube. Native scrolling cancels the tap.
  skyCanvas.addEventListener("click", () => {
    if (playback === "playing" && time - tapped > 1.1) tapped = time;
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
  // Radix hides the landing page from assistive technology while the tutorial is open.
  new MutationObserver(sync).observe(landing, { attributeFilter: ["aria-hidden"] });
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", () => {
    if (reduced.matches && playback === "playing") setPlayback("interrupted");
    else if (!reduced.matches && playback === "interrupted") setPlayback("playing");
  });
  toggle.addEventListener("click", () => setPlayback(playback === "playing" ? "paused" : "playing"));
  setPlayback(playback);
  toggle.hidden = false;
}
