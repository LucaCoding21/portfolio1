"use client";

/**
 * Renders the /seo hero's lighthouse (the same shaders as HeroDither) as
 * still frames for the share images: the tower drawn whole, the intro done,
 * the beam held at a chosen angle. Each frame is drawn one texel per dither
 * cell and scaled up with hard edges, so the dots stay crisp in the image.
 *
 * ?sweep=1 shows the beam at twelve angles, to pick from.
 * ?save=1 saves what's shown into assets/seo-og as <name>.png.
 *
 * Only needed again if the lighthouse itself changes: the share image's words
 * live in lib/seoOg.tsx.
 */

import { useEffect, useState } from "react";

type Vec3 = [number, number, number];
type Still = {
  name: string;
  w: number;
  h: number;
  /** image px per dither cell */
  cell: number;
  /** where the tower sits (0 to 1 from the bottom left) and its height as a share of the image */
  focus: [number, number, number];
  /** the beam's angle, as the hero's clock in seconds (the beam turns at 0.3 rad/s) */
  time: number;
  ro?: Vec3;
  ta?: Vec3;
  zoom?: number;
  len?: number;
};

const LOW: Pick<Still, "ro" | "ta" | "zoom" | "len"> = {
  ro: [-1.3, 0.25, 5.0],
  ta: [0.2, 4.6, 0.0],
  zoom: 1.25,
  len: 14,
};

/** the still the share image uses (William's pick, Dec 3 2026): the beam up
 * to the top right, leaving the left clear for the guarantee */
const STILLS: Still[] = [{ name: "bg-clean", w: 1200, h: 630, cell: 3, focus: [0.77, 0.4, 1.08], time: 1.75 }];

export default function Capture() {
  const [shots, setShots] = useState<{ name: string; url: string; note: string }[]>([]);
  const [status, setStatus] = useState("drawing");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const sweep = params.has("sweep");
      const save = params.has("save");
      const list: Still[] = sweep
        ? Array.from({ length: 12 }, (_, k) => ({
            name: `sweep-${k}`,
            w: 1200,
            h: 630,
            cell: 3,
            focus: [0.76, 0.42, 1] as [number, number, number],
            time: +(k * ((Math.PI * 2) / 12 / 0.3)).toFixed(2),
          }))
        : STILLS;
      const { SCENE, COMPOSITE, VERTEX } = await import("@/components/seo/hero-dither/shaders");
      const jobs = list.map((s) => ({
        name: s.name,
        note: `t ${s.time}`,
        draw: () => drawStill(s, SCENE, COMPOSITE, VERTEX),
      }));
      const out: { name: string; url: string; note: string }[] = [];
      for (const job of jobs) {
        if (cancelled) return;
        const canvas = job.draw();
        if (!canvas) {
          setStatus("WebGL failed");
          return;
        }
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
        if (!blob) continue;
        let note = job.note;
        if (save) {
          const res = await fetch(`/seo-og/save?name=${job.name}`, { method: "POST", body: blob });
          const j = await res.json();
          note += ` · saved ${Math.round(j.bytes / 1024)} KB`;
        }
        out.push({ name: job.name, url: URL.createObjectURL(blob), note });
      }
      if (!cancelled) {
        setShots(out);
        setStatus(save ? "saved" : "drawn");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main style={{ padding: 24, background: "#222", minHeight: "100vh", color: "#fff", fontFamily: "system-ui" }}>
      <p data-status={status} style={{ margin: "0 0 16px" }}>
        {status}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        {shots.map((s) => (
          <figure key={s.name} style={{ margin: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.url} alt={s.name} style={{ display: "block", maxWidth: 560, imageRendering: "pixelated" }} />
            <figcaption style={{ fontSize: 13, marginTop: 6 }}>
              {s.name} · {s.note}
            </figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}

function drawStill(s: Still, SCENE: string, COMPOSITE: string, VERTEX: string) {
  const cols = Math.ceil(s.w / s.cell);
  const rows = Math.ceil(s.h / s.cell);
  const gl3 = document.createElement("canvas");
  gl3.width = cols;
  gl3.height = rows;
  const gl = gl3.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;

  const build = (frag: string) => {
    const prog = gl.createProgram()!;
    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(vs, VERTEX);
    gl.shaderSource(fs, frag);
    gl.compileShader(vs);
    gl.compileShader(fs);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "position");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  };
  const scene = build(SCENE);
  const comp = build(COMPOSITE);
  if (!scene || !comp) return null;

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  const cam = { ...LOW, ...s };
  const shared = (prog: WebGLProgram) => {
    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform2f(u("uRes"), cols, rows);
    gl.uniform1f(u("uTime"), s.time);
    gl.uniform2f(u("uFocus"), s.focus[0], s.focus[1]);
    gl.uniform1f(u("uSize"), s.focus[2]);
    gl.uniform1f(u("uCell"), s.cell);
    gl.uniform3fv(u("uRo"), cam.ro!);
    gl.uniform3fv(u("uTa"), cam.ta!);
    gl.uniform1f(u("uZoom"), cam.zoom!);
    gl.uniform1f(u("uSpread"), 0.06);
    gl.uniform1f(u("uLen"), cam.len!);
    gl.uniform3fv(u("uLight"), [-0.6, 0.3, 0.75]);
  };

  gl.viewport(0, 0, cols, rows);
  gl.useProgram(scene);
  shared(scene);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(comp);
  shared(comp);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(gl.getUniformLocation(comp, "uScene"), 0);
  gl.uniform1f(gl.getUniformLocation(comp, "uIntroT"), 99);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  // scaled up with hard edges, cropped to the image's size
  const out = document.createElement("canvas");
  out.width = s.w;
  out.height = s.h;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(gl3, 0, 0, cols * s.cell, rows * s.cell);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return out;
}
