import { useRef } from 'react'
import { getReference } from '../reference'
import { useScene, type Renderer } from './engine'

/*
 * Macro footage of a test pad reacting: reagent-orange ink folding into violet, as in water.
 * The two colours are real Marquis reactions from NIJ Standard-0604.01 (amphetamine, then morphine), so the film
 * shows colours the app actually reads (graded more saturated, like film stock; the evidence views never are).
 * It answers touch: the finger stirs the ink, and a tap is a drop of sample that reacts violet where it lands.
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
uniform vec2 u_ptr;     // finger / mouse, in uv space
uniform float u_over;   // 0..1 while it is over the film
uniform float u_press;  // 1 on a press, decaying
uniform vec3 u_tap;     // latest tap: uv position, age in seconds

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float t = u_t * 0.035;

  // Touch stirs the ink: a swirl around the finger, stronger while pressing.
  vec2 d = uv - u_ptr;
  float prox = exp(-dot(d, d) * 7.0);
  float stir = prox * (0.35 * u_over + 1.1 * u_press);
  vec2 st = uv * 1.5 + vec2(-d.y, d.x) * stir * 1.6;

  vec2 q = vec2(fbm(st + vec2(0.0, t)), fbm(st + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(st + 3.2 * q + vec2(1.7, 9.2) + 1.3 * t), fbm(st + 3.2 * q + vec2(8.3, 2.8) - t));
  float f = fbm(st + 3.4 * r);

  // A tap is a drop of sample: the reagent reacts there, a violet bloom that spreads and fades over ~3 s.
  vec2 dt = uv - u_tap.xy;
  float life = smoothstep(0.0, 0.18, u_tap.z) * (1.0 - smoothstep(1.4, 3.0, u_tap.z));
  float bloom = exp(-dot(dt, dt) / (0.012 + 0.07 * min(u_tap.z, 2.2))) * life * (0.6 + 0.4 * f);

  // The reaction front: reagent-orange on one side, violet advancing into it, drifting slowly back and forth.
  float sweep = sin(u_t * 0.045) * 0.28;
  float front = smoothstep(-0.1, 0.55, -uv.y * 1.1 + uv.x * 0.12 + sweep + (r.x - 0.5) * 1.0);
  front = clamp(front + prox * u_over * 0.45 + bloom * 1.4, 0.0, 1.0);
  vec3 ink = mix(${vec3(neg)} * 1.15, ${vec3(pos)} * 1.6, front);

  float dens = max(smoothstep(0.24, 0.78, f), bloom * 0.85);
  vec3 col = ink * dens * 1.75;
  col += ink * stir * 0.5;                                                      // stirred ink glows
  col += vec3(0.94, 0.94, 0.98) * pow(smoothstep(0.55, 0.95, f), 4.0) * 0.38;   // filaments catching light
  col *= 0.45 + 0.55 * smoothstep(0.1, 0.9, length(q));                         // depth
  col *= smoothstep(1.45, 0.2, length(uv * vec2(0.8, 1.0)));                    // lens vignette
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.35);                                             // film stock: saturated
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null }
  return s
}

export function createReaction(canvas: HTMLCanvasElement): Renderer | null {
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
  const u = (name: string) => gl.getUniformLocation(prog, name)
  const uRes = u('u_res'), uT = u('u_t'), uPtr = u('u_ptr'), uOver = u('u_over'), uPress = u('u_press'), uTap = u('u_tap')

  return {
    draw({ t, w, h, pointer, taps }) {
      // CSS px (y down) -> the shader's uv: centred, y up, in units of the canvas height.
      const uvX = (x: number) => (x - w / 2) / h, uvY = (y: number) => (h / 2 - y) / h
      const tap = taps[taps.length - 1]
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uT, t + 40)
      gl.uniform2f(uPtr, uvX(pointer.x), uvY(pointer.y))
      gl.uniform1f(uOver, pointer.over)
      gl.uniform1f(uPress, pointer.press)
      gl.uniform3f(uTap, tap ? uvX(tap.x) : 0, tap ? uvY(tap.y) : 0, tap ? tap.age : 99)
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
  useScene(ref, createReaction, { dprCap: 1, scale: 0.5, fps: 30, still: 30 })
  return <canvas ref={ref} className="scene-canvas scene-soft" aria-hidden="true" />
}
