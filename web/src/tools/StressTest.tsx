import { useEffect, useRef, useState } from 'react';
import { Flame, Square } from 'lucide-react';
import { formatText, useI18n } from '../i18n';

interface StressTestProps {
  onMetric: (summary: string) => void;
}

const VERT_SRC = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG_SRC = `
precision highp float;
uniform vec2 u_res;
uniform float u_t;
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  vec2 z = uv * 1.4;
  vec2 c = vec2(0.355 + 0.08 * sin(u_t * 0.4), 0.355 + 0.08 * cos(u_t * 0.3));
  float iter = 0.0;
  for (int i = 0; i < 120; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    if (dot(z, z) > 4.0) break;
    iter += 1.0;
  }
  float m = iter / 120.0;
  gl_FragColor = vec4(0.1 + 0.9 * m, 0.3 * sin(m * 6.28 + u_t) + 0.5, 0.9 - 0.7 * m, 1.0);
}
`;

export function StressTest({ onMetric }: StressTestProps) {
  const { t } = useI18n();
  const st = t.tools.stress;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [running, setRunning] = useState(false);
  const [durationSec, setDurationSec] = useState(120);
  const [elapsed, setElapsed] = useState(0);
  const [fps, setFps] = useState(0);
  const [dropPct, setDropPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const stop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setRunning(false);
  };

  useEffect(() => stop, []);

  const start = () => {
    setError(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { powerPreference: 'high-performance' });
    if (!gl) {
      setError(st.noWebGl);
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) {
      setError(st.shaderError);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uT = gl.getUniformLocation(prog, 'u_t');

    setRunning(true);
    setElapsed(0);
    setDropPct(0);

    const startTime = performance.now();
    let lastSec = startTime;
    let frames = 0;
    const samples: number[] = [];

    const loop = (now: number) => {
      const sec = (now - startTime) / 1000;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uT, sec);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      frames += 1;

      if (now - lastSec >= 1000) {
        const curFps = Math.round((frames * 1000) / (now - lastSec));
        samples.push(curFps);
        setFps(curFps);
        setElapsed(Math.floor(sec));

        const baseSlice = samples.slice(0, Math.min(10, samples.length));
        const recentSlice = samples.slice(-Math.min(10, samples.length));
        const baseAvg = baseSlice.reduce((a, b) => a + b, 0) / baseSlice.length;
        const recentAvg = recentSlice.reduce((a, b) => a + b, 0) / recentSlice.length;
        const drop =
          baseAvg > 0 ? Math.max(0, Math.round(((baseAvg - recentAvg) / baseAvg) * 100)) : 0;
        setDropPct(drop);
        onMetric(
          formatText(st.metricSummary, {
            elapsed: Math.floor(sec),
            fps: curFps,
            drop,
          })
        );

        frames = 0;
        lastSec = now;
      }

      if (sec >= durationSec) {
        stop();
        return;
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <select
            disabled={running}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200"
          >
            <option value={120}>{st.duration2m}</option>
            <option value={180}>{st.duration3m}</option>
            <option value={300}>{st.duration5m}</option>
          </select>
          {!running ? (
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500"
            >
              <Flame className="h-3.5 w-3.5" /> {st.startBtn}
            </button>
          ) : (
            <button
              type="button"
              onClick={stop}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
            >
              <Square className="h-3.5 w-3.5" />{' '}
              {formatText(st.stopBtn, { elapsed, total: durationSec })}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span>
            {st.fpsLabel} <strong className="text-sky-400">{fps}</strong>
          </span>
          <span>
            {st.fpsDropLabel}{' '}
            <strong className={dropPct >= 30 ? 'text-rose-400' : 'text-emerald-400'}>
              {dropPct}%
            </strong>
          </span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={640}
        height={240}
        className="h-44 w-full rounded-xl border border-slate-800 bg-black"
      />
      {error && <p className="text-xs text-rose-400">{error}</p>}
    </div>
  );
}
