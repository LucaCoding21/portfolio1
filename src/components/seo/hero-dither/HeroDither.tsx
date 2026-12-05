"use client";

/**
 * The /seo hero's background (Dec 2 2026, by request: the woodworker photo
 * is out): a lighthouse in 3D, dithered, its yellow beam sweeping round on
 * its own. William picked the low angle (from the foot of the rock, looking
 * up) for wide cards and "Corner" for phones (the same view with the tower
 * huge on the right edge, partly cropped), each from several framings.
 *
 * Built for speed (Dec 2 2026):
 *  - The lighthouse never moves, so it's marched once per canvas size into a
 *    texture (SCENE); every frame after that only adds the beam, the lens
 *    glow and the dither over it (COMPOSITE), which costs next to nothing,
 *    phones included.
 *  - The shaders load in their own chunk, and the canvas starts once the
 *    page is idle, after the headline has painted (the canvas is never the
 *    largest paint).
 *  - Where the browser can compile shaders off the main thread
 *    (KHR_parallel_shader_compile), it waits for them without blocking.
 *  - The tower is drawn in six strips over six frames, so a slow GPU never
 *    stalls the page; the intro starts once it's whole.
 *  - Where WebGL would run on the CPU (failIfMajorPerformanceCaveat: no GPU,
 *    or a blocked one, as in PageSpeed's headless Chrome) there's no canvas
 *    at all: the card stays ink, the words as they are. Drawing the tower in
 *    software held Lighthouse's page up for 6.5s.
 *  - It only runs while the hero is on screen and the tab is visible; with
 *    reduced motion it draws one still frame with no intro.
 *
 * The intro (Dec 2 2026), William's pick of five: "develop", the tower coming
 * up through the dither's own order like a print in the tray, then the lamp
 * lighting and the beam starting (in COMPOSITE). It starts once the tower is
 * drawn, and doesn't play with reduced motion. The others (a scan line, dots
 * gathering, the lamp igniting, dither blocks resolving) were deleted.
 */

import { useEffect, useRef } from "react";
import st from "./HeroDither.module.css";

type Vec3 = [number, number, number];

type Framing = {
  /** the camera and what it looks at */
  ro: Vec3;
  ta: Vec3;
  /** distance / height in view: lower is a wider lens */
  zoom: number;
  /** where the lighthouse sits, 0 to 1 of the canvas from the bottom left, and its height as a share of the canvas */
  focus: [number, number, number];
  /** how fast the beam widens, and how far it reaches */
  spread: number;
  len: number;
  /** the moonlight */
  light: Vec3;
  /** CSS px per dither cell */
  cell: number;
};

/** the low angle, William's pick for wide cards */
const WIDE: Framing = {
  ro: [-1.3, 0.25, 5.0],
  ta: [0.2, 4.6, 0.0],
  zoom: 1.25,
  focus: [0.74, 0.46, 1],
  spread: 0.06,
  len: 14,
  light: [-0.6, 0.3, 0.75],
  cell: 1.5,
};

/** "Corner", William's pick for phones (cards 600px wide or less) */
const PHONE: Framing = {
  ro: [-1.3, 0.25, 5.0],
  ta: [0.2, 4.6, 0.0],
  zoom: 1.25,
  focus: [0.94, 0.56, 0.92],
  spread: 0.06,
  len: 14,
  light: [-0.6, 0.3, 0.75],
  cell: 1.5,
};

/** how long the intro runs, seconds */
const INTRO_LENGTH = 2.4;

const SHARED = ["uRes", "uTime", "uFocus", "uSize", "uCell", "uRo", "uTa", "uZoom", "uSpread", "uLen", "uLight"];

export default function HeroDither({
  className,
  focus,
}: {
  className?: string;
  /** a fixed framing for small cards (the homepage hero's SEO announcement,
   *  Dec 5 2026): where the tower sits, 0 to 1 from the bottom left, and its
   *  height as a share of the card; the low angle's camera either way */
  focus?: [number, number, number];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const focusKey = focus?.join(",") ?? "";

  useEffect(() => {
    const host = wrap.current;
    if (!host) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    const start = async () => {
      const { SCENE, COMPOSITE, VERTEX } = await import("./shaders");
      if (cancelled) return;
      const canvas = document.createElement("canvas");
      // no lighthouse where WebGL would run on the CPU (no GPU, or a blocked
      // one, as in the headless Chrome PageSpeed uses): marching the tower in
      // software held the page up for 6.5s in Lighthouse (Dec 2 2026)
      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: false,
        failIfMajorPerformanceCaveat: true,
      });
      if (!gl) return;
      canvas.className = st.canvas;
      host.appendChild(canvas);

      // compile both programs; where the browser allows, without blocking the page
      const parallel = gl.getExtension("KHR_parallel_shader_compile");
      const build = (frag: string) => {
        const prog = gl.createProgram();
        const vs = gl.createShader(gl.VERTEX_SHADER);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        if (!prog || !vs || !fs) return null;
        gl.shaderSource(vs, VERTEX);
        gl.shaderSource(fs, frag);
        gl.compileShader(vs);
        gl.compileShader(fs);
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.bindAttribLocation(prog, 0, "position");
        gl.linkProgram(prog);
        return { prog, vs, fs };
      };
      const scene = build(SCENE);
      const comp = build(COMPOSITE);
      if (!scene || !comp) return;
      if (parallel) {
        while (
          !cancelled &&
          !(
            gl.getProgramParameter(scene.prog, parallel.COMPLETION_STATUS_KHR) &&
            gl.getProgramParameter(comp.prog, parallel.COMPLETION_STATUS_KHR)
          )
        ) {
          await new Promise((r) => requestAnimationFrame(r));
        }
        if (cancelled) return;
      }
      for (const p of [scene, comp]) {
        if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
          if (process.env.NODE_ENV !== "production") {
            console.error("[HeroDither]", gl.getShaderInfoLog(p.fs) || gl.getProgramInfoLog(p.prog));
          }
          canvas.remove();
          return;
        }
      }
      const locate = (prog: WebGLProgram, names: string[]) => {
        const u: Record<string, WebGLUniformLocation | null> = {};
        for (const n of names) u[n] = gl.getUniformLocation(prog, n);
        return u;
      };
      const us = locate(scene.prog, SHARED);
      const uc = locate(comp.prog, [...SHARED, "uScene", "uIntroT"]);

      const buf = gl.createBuffer();
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // the stored tower: one texel per cell
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const fixed: Framing | null = focusKey
        ? { ...WIDE, focus: focusKey.split(",").map(Number) as [number, number, number] }
        : null;
      const framing = () => fixed ?? (host.getBoundingClientRect().width <= 600 ? PHONE : WIDE);

      let cols = 1;
      let rows = 1;
      let cssCell = 1.5;
      const setShared = (u: Record<string, WebGLUniformLocation | null>, f: Framing, time: number) => {
        gl.uniform2f(u.uRes, cols, rows);
        gl.uniform1f(u.uTime, time);
        gl.uniform2f(u.uFocus, f.focus[0], f.focus[1]);
        gl.uniform1f(u.uSize, f.focus[2]);
        gl.uniform1f(u.uCell, cssCell);
        gl.uniform3fv(u.uRo, f.ro);
        gl.uniform3fv(u.uTa, f.ta);
        gl.uniform1f(u.uZoom, f.zoom);
        gl.uniform1f(u.uSpread, f.spread);
        gl.uniform1f(u.uLen, f.len);
        gl.uniform3fv(u.uLight, f.light);
      };

      // size the canvas and draw the tower into the texture, once per size, in
      // strips over a few frames so a slow GPU never stalls the page
      const STRIPS = 6;
      let drawnFor = "";
      let stripsLeft = 0;
      const prepare = () => {
        const f = framing();
        const r = host.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const device = Math.max(1, Math.round(f.cell * dpr));
        cssCell = device / dpr;
        cols = Math.max(1, Math.ceil(r.width / cssCell));
        rows = Math.max(1, Math.ceil(r.height / cssCell));
        const key = `${cols}x${rows}:${f === PHONE ? "p" : "w"}`;
        if (key === drawnFor) return;
        drawnFor = key;
        canvas.width = cols;
        canvas.height = rows;
        canvas.style.width = `${cols * cssCell}px`;
        canvas.style.height = `${rows * cssCell}px`;

        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        stripsLeft = STRIPS;
      };
      // one strip of the tower per frame, top down
      const drawStrip = () => {
        const f = framing();
        const h = Math.ceil(rows / STRIPS);
        const y = (stripsLeft - 1) * h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, cols, rows);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, y, cols, h);
        gl.useProgram(scene.prog);
        setShared(us, f, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        stripsLeft--;
      };

      const t0 = performance.now();
      let introStart = -1;
      let shown = false;
      const draw = (now: number) => {
        prepare();
        if (stripsLeft > 0) {
          drawStrip();
          // the first time, wait for the whole tower before showing anything
          if (!shown) return;
        }
        const f = framing();
        if (!shown) {
          shown = true;
          canvas.classList.add(st.shown);
        }
        if (introStart < 0) introStart = now;
        const introT = (now - introStart) / 1000;
        gl.viewport(0, 0, cols, rows);
        gl.useProgram(comp.prog);
        setShared(uc, f, reduced ? 14 : (now - t0) / 1000);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(uc.uScene, 0);
        gl.uniform1f(uc.uIntroT, reduced ? 99 : Math.min(introT, INTRO_LENGTH * 4));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      let raf = 0;
      let visible = true;
      const loop = (now: number) => {
        draw(now);
        raf = requestAnimationFrame(loop);
      };
      const update = () => {
        const run = visible && !document.hidden && !reduced;
        if (run && !raf) raf = requestAnimationFrame(loop);
        if (!run && raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      };

      const ro = new ResizeObserver(() => draw(performance.now()));
      ro.observe(host);

      const io = new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        update();
      });
      io.observe(host);
      document.addEventListener("visibilitychange", update);
      update();
      if (reduced) {
        // no loop with reduced motion: the strips, then one still frame
        const still = () => {
          draw(performance.now());
          if (!shown && !cancelled) requestAnimationFrame(still);
        };
        requestAnimationFrame(still);
      }

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", update);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
      };
    };

    // once the page is idle, so the canvas never holds up the headline
    const useIdle = "requestIdleCallback" in window;
    const idle = useIdle
      ? window.requestIdleCallback(() => void start(), { timeout: 600 })
      : window.setTimeout(() => void start(), 1);

    return () => {
      cancelled = true;
      if (useIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      cleanup?.();
    };
  }, [focusKey]);

  return <div ref={wrap} className={className} aria-hidden />;
}
