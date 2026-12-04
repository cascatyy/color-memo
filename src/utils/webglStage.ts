import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadImage } from './webPlatform';

const vertex = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D uPhoto;
uniform vec2 uResolution;
uniform vec2 uImageSize;
uniform float uSplit;
uniform float uVelocity;
uniform float uGrain;
uniform float uTime;
out vec4 pixel;

float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uResolution;
  float fit = max(uResolution.x / uImageSize.x, uResolution.y / uImageSize.y);
  vec2 cover = uResolution / (uImageSize * fit);
  vec2 center = screen - 0.5;
  vec2 wave = vec2(sin(screen.y * 13.0 + uTime * 9.0), sin(screen.x * 10.0 - uTime * 8.0));
  vec2 uv = (center + wave * uVelocity * 0.008) * cover + 0.5;
  vec2 fringe = (vec2(1.0, 0.08) + center) * uVelocity * 0.010 * cover;
  vec3 color = texture(uPhoto, uv).rgb;
  if (uVelocity != 0.0) {
    color.r = texture(uPhoto, uv + fringe).r;
    color.b = texture(uPhoto, uv - fringe).b;
  }
  float vignette = smoothstep(0.20, 0.72, length(center));
  if (screen.x < uSplit) {
    float luma = dot(color, vec3(0.213, 0.715, 0.072));
    color = (mix(vec3(luma), color, 0.35) - 0.5) * 0.84 + 0.5;
    color *= 1.0 - vignette * 0.08;
  } else {
    color *= 1.0 - vignette * abs(uVelocity) * 0.09;
  }
  vec2 cell = gl_FragCoord.xy / max(1.0, uResolution.x / 980.0);
  color += (mix(grain(cell + floor(uTime * 24.0)), grain(floor(cell * 0.56) - floor(uTime * 24.0)), 0.24) - 0.5) * uGrain;
  pixel = vec4(color, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createOptics(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return;
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (program && vs && fs) {
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
  }
  if (vs) gl.deleteShader(vs);
  if (fs) gl.deleteShader(fs);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return;
  }
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform('uResolution');
  const imageSize = uniform('uImageSize');
  const split = uniform('uSplit');
  const velocity = uniform('uVelocity');
  const grain = uniform('uGrain');
  const time = uniform('uTime');
  gl.uniform1i(uniform('uPhoto'), 0);

  return {
    upload(image: HTMLImageElement) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) return false;
      gl.uniform2f(imageSize, image.naturalWidth, image.naturalHeight);
      return true;
    },
    render(curtain: number, energy: number, now: number) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolution, width, height);
      gl.uniform1f(split, curtain);
      gl.uniform1f(velocity, energy);
      gl.uniform1f(grain, Math.min(0.065, Math.abs(energy) * 0.08));
      gl.uniform1f(time, now * 0.001 % 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

type Optics = NonNullable<ReturnType<typeof createOptics>>;
interface Impulse { strength: number; time: number }

export function WebGLSplitCanvas({ src, split, impulse, onCurtain }: {
  src: string;
  split: number;
  impulse?: Impulse;
  onCurtain: (split?: number) => void;
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const stage = useRef<{ update: (split: number, impulse?: Impulse) => void }>(null);
  const latest = useRef({ split, impulse });
  const [optics, setOptics] = useState<Optics>();
  const [readySrc, setReadySrc] = useState<string>();

  useLayoutEffect(() => {
    latest.current = { split, impulse };
    stage.current?.update(split, impulse);
  }, [split, impulse]);

  useEffect(() => {
    const canvas = surface.current;
    if (!canvas) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let renderer: Optics | undefined;
    const reset = () => {
      renderer?.dispose();
      renderer = undefined;
      setReadySrc(undefined);
      if (!reduced.matches) {
        try { renderer = createOptics(canvas); } catch { /* Keep the photo layers visible. */ }
      }
      setOptics(renderer);
    };
    const lose = (event: Event) => {
      event.preventDefault();
      renderer = undefined;
      setOptics(undefined);
      setReadySrc(undefined);
    };
    reset();
    reduced.addEventListener('change', reset);
    canvas.addEventListener('webglcontextlost', lose);
    canvas.addEventListener('webglcontextrestored', reset);
    return () => {
      reduced.removeEventListener('change', reset);
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', reset);
      renderer?.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    const canvas = surface.current;
    if (!optics || !canvas) return;
    let disposed = false;
    let loaded = false;
    let rafId = 0;
    let previousTime = 0;
    let current = latest.current.split;
    let target = current;
    let lastImpulse: Impulse | undefined;
    let velocity = 0;
    function stop() {
      cancelAnimationFrame(rafId);
      rafId = previousTime = 0;
    }
    function frame(now: number) {
      rafId = 0;
      const delta = previousTime ? Math.min(48, now - previousTime) : 16.67;
      previousTime = now;
      current += (target - current) * (1 - Math.exp(-delta / 36));
      velocity *= Math.exp(-delta / 72);
      if (Math.abs(target - current) < 0.00025) current = target;
      if (Math.abs(velocity) < 0.001) velocity = 0;
      optics?.render(current, velocity, now);
      onCurtain(current);
      if (current !== target || velocity !== 0) wake();
      else previousTime = 0;
    }
    function wake() {
      if (loaded && !rafId && !document.hidden) rafId = requestAnimationFrame(frame);
    }
    function resize() {
      if (loaded) optics?.render(current, velocity, performance.now());
    }
    function visibility() {
      stop();
      current = target;
      velocity = 0;
      if (loaded) onCurtain(current);
      if (!document.hidden) resize();
    }
    stage.current = {
      update(next, pulse) {
        target = next;
        if (pulse && pulse !== lastImpulse && performance.now() - pulse.time < 450) {
          velocity = Math.max(-1, Math.min(1, velocity * 0.5 + pulse.strength));
          lastImpulse = pulse;
        }
        if (current !== target || velocity !== 0) wake();
      },
    };
    void loadImage(src).then(image => {
      if (disposed || !optics.upload(image)) return;
      loaded = true;
      current = target;
      stage.current?.update(latest.current.split, latest.current.impulse);
      resize();
      onCurtain(current);
      setReadySrc(src);
    }).catch(() => { /* The image fallback owns its own loading state. */ });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : undefined;
    observer?.observe(canvas);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      disposed = true;
      stop();
      stage.current = null;
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
      onCurtain();
    };
  }, [optics, src, onCurtain]);

  return createElement('canvas', {
    ref: surface,
    className: 'optical-stage-canvas',
    'aria-hidden': true,
    'data-ready': optics && readySrc === src ? '' : undefined,
  });
}
