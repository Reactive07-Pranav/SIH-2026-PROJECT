import { useRef } from 'react'
import { getReference } from '../reference'
import { useScene, type Renderer } from './engine'

/*
 * Macro footage of a test pad reacting: reagent-orange ink folding into violet, as in water.
 * The two colours are real Marquis reactions from NIJ Standard-0604.01 (amphetamine, then morphine), so the film
 * shows colours the app actually reads.
 * Domain-warped fbm in a fragment shader; without WebGL the CSS backdrop behind it shows instead.
 */

const reaction = (id: string, fallback: number[]) => getReference().reactions.find(r => r.id === id)?.srgb ?? fallback
const neg = reaction('marquis:amphetamine:1', [217, 96, 59])
const pos = reaction('marquis:morphine:1', [84, 25, 78])
const vec3 = (c: readonly number[]) => `vec3(${c.map(v => (v / 255).toFixed(4)).join(',')})`

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_t;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float t = u_t * 0.035;
  vec2 st = uv * 1.5;
  vec2 q = vec2(fbm(st + vec2(0.0, t)), fbm(st + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(st + 3.2 * q + vec2(1.7, 9.2) + 1.3 * t), fbm(st + 3.2 * q + vec2(8.3, 2.8) - t));
  float f = fbm(st + 3.4 * r);

  // The reaction front: reagent-orange on one side, violet advancing into it, drifting slowly back and forth.
  float sweep = sin(u_t * 0.045) * 0.28;
  float front = smoothstep(-0.1, 0.55, -uv.y * 1.1 + uv.x * 0.12 + sweep + (r.x - 0.5) * 1.0);
  vec3 ink = mix(${vec3(neg)}, ${vec3(pos)} * 1.35, front);

  float dens = smoothstep(0.24, 0.78, f);
  vec3 col = ink * dens * 1.55;
  col += vec3(0.94, 0.94, 0.98) * pow(smoothstep(0.55, 0.95, f), 4.0) * 0.38;   // filaments catching light
  col *= 0.45 + 0.55 * smoothstep(0.1, 0.9, length(q));                         // depth
  col *= smoothstep(1.45, 0.2, length(uv * vec2(0.8, 1.0)));                    // lens vignette
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null }
  return s
}

function createReaction(canvas: HTMLCanvasElement): Renderer | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return null
  const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, FRAG)
  if (!vs || !fs) return null
  const prog = gl.createProgram()!
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  gl.useProgram(prog)

  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const uRes = gl.getUniformLocation(prog, 'u_res'), uT = gl.getUniformLocation(prog, 'u_t')

  return {
    draw({ t }) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uT, t + 40)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.deleteBuffer(buf); gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs)
      // Free the context slot only on a real unmount; a re-run effect reuses this canvas and its context.
      if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

export default function ReactionScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  // Ink is soft: render at reduced resolution and let the browser scale it up.
  useScene(ref, createReaction, { dprCap: 1, scale: 0.6, fps: 30, still: 30 })
  return <canvas ref={ref} className="scene-canvas scene-soft" aria-hidden="true" />
}
