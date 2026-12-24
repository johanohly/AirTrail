import { TAB_H, TAB_IN, TAB_OUT } from './tab';
import { bendOf, EYE, type Flight, pointOf } from './turner';

/*
 * Draws the sheets in the air, and the shade they cast, on a canvas over the
 * book. A page lying down is flat at depth zero, where the view is one to one,
 * so a sheet leaves and lands exactly on the picture underneath.
 */

const SHEET = `#version 300 es
in vec2 at;
uniform vec2 page, origin, view;
uniform vec4 shape; // angle, bend, twist, grip
uniform vec4 part; // from and to along the sheet, then down it
uniform float eye, lift, thick;
out vec2 uv;
out float turn;
void main() {
  float s = mix(part.x, part.y, at.x), v = mix(part.z, part.w, at.y);
  float angle = shape.x + shape.z * (v - shape.w) * (shape.w > .5 ? 1. : -1.);
  float from = angle - shape.y * .5;
  float to = from + shape.y * s;
  vec3 p;
  if (abs(shape.y) < 1e-3) {
    p = vec3(s * page.x * cos(angle), 0., s * page.x * sin(angle));
    to = angle;
  } else {
    p = vec3(page.x * (sin(to) - sin(from)) / shape.y, 0.,
             page.x * (cos(from) - cos(to)) / shape.y);
  }
  // A board has a front and a back. Either is level when it lies down.
  p.x += lift * sin(to);
  p.z += -lift * cos(to) - thick * (1. - cos(to)) * .5;
  p.y = (v - .5) * page.y;
  uv = at;
  turn = to;
  float w = 1. - p.z / eye;
  // Centred on the spine, which is where the eye is.
  vec2 clip = ((origin + p.xy / w) / view) * 2. - 1.;
  gl_Position = vec4(clip.x * w, -clip.y * w, -(p.z + thick) / eye * .8 * w, w);
}`;

const FOLD = '#define FOLD .44';

const PAPER = `#version 300 es
${FOLD}
precision highp float;
in vec2 uv;
in float turn;
uniform sampler2D front, back;
uniform float plain, solid;
uniform vec2 near; // how closed in the front and the back are
uniform vec3 color;
out vec4 result;
void main() {
  bool up = gl_FrontFacing;
  vec4 c = up ? texture(front, uv) : texture(back, vec2(1. - uv.x, uv.y));
  if (plain > .5) c = vec4(color, 1.) * texture(front, uv).a;
  if (c.a < .02) discard;
  vec3 n = vec3(-sin(turn), 0., cos(turn)) * (up ? 1. : -1.);
  // Lit from the upper left. Lying flat is exactly as bright as the picture.
  float light = dot(n, vec3(-.36, 0., .93)) / .93;
  // Cream paper stays warm in the shade, with light coming through it.
  vec3 dim = plain > .5 || solid > .5 ? vec3(.6) : vec3(.80, .75, .66);
  vec3 shade = mix(dim, vec3(1.), clamp(light, 0., 1.));
  shade += max(light - 1., 0.) * .28;
  vec3 lit = c.rgb * min(shade, vec3(1.05));
  float a = (up ? near.x : near.y) * FOLD * exp(-uv.x * 7.);
  result = vec4(mix(lit, vec3(.13, .09, .03) * c.a, a), c.a);
}`;

const SHADOW = `#version 300 es
in vec2 at;
uniform vec2 page, origin, view;
uniform float side;
out vec2 spot;
void main() {
  spot = at;
  vec2 px = origin + vec2(at.x * page.x * side, (at.y - .5) * page.y);
  vec2 clip = px / view * 2. - 1.;
  gl_Position = vec4(clip.x, -clip.y, 0., 1.);
}`;

const SHADE = `#version 300 es
${FOLD}
precision highp float;
in vec2 spot;
uniform vec2 reach; // how far the sheet hangs over this page, top and bottom
uniform float height, strength, radius, near;
uniform vec2 page;
out vec4 result;
void main() {
  float edge = mix(reach.x, reach.y, spot.y);
  float soft = .05 + height * .34;
  float under = 1. - smoothstep(edge - soft * .55, edge + soft, spot.x);
  float fold = exp(-spot.x * 7.);
  float shadow = strength * under * mix(.30, .17, height);
  float a = max(shadow, near * FOLD * fold);
  // Keep to the page's rounded corners.
  vec2 q = vec2(spot.x * page.x, abs(spot.y - .5) * page.y);
  vec2 d = q - vec2(page.x, page.y * .5) + radius;
  float r = d.x > 0. && d.y > 0. ? length(d) - radius : -1.;
  a *= 1. - smoothstep(-.7, .7, r);
  result = vec4(vec3(.13, .09, .03) * a, a);
}`;

/*
 * Less light reaches the fold the further two facing pages have closed. Open
 * flat it is none, so a sheet leaves and lands without a change.
 */
const closed = (between: number) => Math.max(0, 1 - between / Math.PI) ** 1.4;

const COLUMNS = 44;
const ROWS = 14;

export const OVER = 6;
const BOARD = 5;

export type Sheet = {
  flight: Flight;
  front: HTMLCanvasElement | null;
  back: HTMLCanvasElement | null;
  /** Stuck to the free edge, so they bend and turn with the sheet. */
  tabs: { front: HTMLCanvasElement; back: HTMLCanvasElement; top: number }[];
};

export type Scene = {
  sheets: Sheet[];
  /** Where the spine is, in the middle of the page's height. */
  origin: { x: number; y: number };
  page: { w: number; h: number };
  /** Whether there is a page to shade on each side. */
  left: boolean;
  right: boolean;
};

export class Air {
  private gl: WebGL2RenderingContext;
  private sheet: WebGLProgram;
  private shade: WebGLProgram;
  private textures = new Map<HTMLCanvasElement, WebGLTexture>();
  private blank: WebGLTexture;
  private grid: WebGLVertexArrayObject;
  private spots = new Map<string, WebGLUniformLocation | null>();
  private anisotropy: EXT_texture_filter_anisotropic | null;
  private count = 0;
  private width = 0;
  private height = 0;

  private static spare: Air | null = null;

  /*
   * One renderer serves every opening of the book. Browsers allow a page few
   * contexts, and WebKit counts a released one until it is collected, so a new
   * one each time could cost the map above its own.
   */
  static take() {
    const spare = Air.spare;
    Air.spare = null;
    return spare && !spare.gl.isContextLost() ? spare : Air.create();
  }

  /** Hands it back, without its pages, for the next opening. */
  release() {
    this.keep(new Set());
    this.clear();
    this.canvas.remove();
    Air.spare = this;
  }

  /** Lets the spare one go, when the page with the book does. */
  static retire() {
    Air.spare?.destroy();
    Air.spare = null;
  }

  private static create() {
    const canvas = document.createElement('canvas');
    canvas.className = 'air';
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    try {
      return gl && new Air(canvas, gl);
    } catch {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
  }

  private constructor(
    readonly canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
  ) {
    this.gl = gl;
    this.sheet = this.program(SHEET, PAPER);
    this.shade = this.program(SHADOW, SHADE);
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');

    const points: number[] = [];
    const order: number[] = [];
    for (let j = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLUMNS; i++) points.push(i / COLUMNS, j / ROWS);
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLUMNS; i++) {
        const a = j * (COLUMNS + 1) + i;
        const b = a + COLUMNS + 1;
        order.push(a, b, a + 1, a + 1, b, b + 1);
      }
    this.count = order.length;
    this.grid = gl.createVertexArray();
    gl.bindVertexArray(this.grid);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(order),
      gl.STATIC_DRAW,
    );

    // Stands in for a page that isn't drawn yet.
    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 246, 223, 255]),
    );
  }

  private program(vertex: string, fragment: string) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? 'Could not link');
    return program;
  }

  private at(program: WebGLProgram, name: string) {
    const key = (program === this.sheet ? 's.' : 'h.') + name;
    let spot = this.spots.get(key);
    if (spot === undefined) {
      spot = this.gl.getUniformLocation(program, name);
      this.spots.set(key, spot);
    }
    return spot;
  }

  resize(width: number, height: number, ratio: number) {
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
  }

  load(page: HTMLCanvasElement) {
    if (this.textures.has(page)) return;
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.anisotropy)
      gl.texParameterf(
        gl.TEXTURE_2D,
        this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
        8,
      );
    this.textures.set(page, texture);
  }

  keep(pages: Set<HTMLCanvasElement>) {
    for (const [page, texture] of this.textures)
      if (!pages.has(page)) {
        this.gl.deleteTexture(texture);
        this.textures.delete(page);
      }
  }

  clear() {
    const { gl } = this;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  private use(page: HTMLCanvasElement | null, unit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (page) this.load(page);
    gl.bindTexture(
      gl.TEXTURE_2D,
      (page && this.textures.get(page)) || this.blank,
    );
  }

  draw(scene: Scene) {
    const { gl, sheet } = this;
    const { page, origin } = scene;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.clear();
    gl.bindVertexArray(this.grid);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (!scene.sheets.length) return;

    gl.disable(gl.DEPTH_TEST);
    this.cast(scene, 1);
    this.cast(scene, -1);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(sheet);
    gl.uniform2f(this.at(sheet, 'view'), this.width, this.height);
    gl.uniform2f(this.at(sheet, 'origin'), origin.x, origin.y);
    gl.uniform1f(this.at(sheet, 'eye'), page.h * EYE);
    gl.uniform1i(this.at(sheet, 'front'), 0);
    gl.uniform1i(this.at(sheet, 'back'), 1);
    for (const [i, s] of scene.sheets.entries()) {
      const { angle, bend, twist, grip } = bendOf(s.flight);
      const before = scene.sheets[i - 1]?.flight.angle ?? Math.PI;
      const after = scene.sheets[i + 1]?.flight.angle ?? 0;
      gl.uniform2f(
        this.at(sheet, 'near'),
        closed(before - angle),
        closed(angle - after),
      );
      const board = s.flight.rigid;
      this.use(s.back, 1);
      this.use(s.front, 0);
      gl.uniform4f(this.at(sheet, 'shape'), angle, bend, twist, grip);
      gl.uniform2f(
        this.at(sheet, 'page'),
        page.w + (board ? OVER : 0),
        page.h + (board ? OVER * 2 : 0),
      );
      gl.uniform1f(this.at(sheet, 'thick'), board ? BOARD : 0);
      gl.uniform1f(this.at(sheet, 'solid'), board ? 1 : 0);
      gl.uniform1f(this.at(sheet, 'plain'), 0);
      gl.uniform4f(this.at(sheet, 'part'), 0, 1, 0, 1);
      if (!board) {
        gl.uniform1f(this.at(sheet, 'lift'), 0);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
        // Always behind its own sheet where the two overlap.
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 2);
        gl.uniform2f(this.at(sheet, 'near'), 0, 0);
        for (const tab of s.tabs) {
          this.use(tab.back, 1);
          this.use(tab.front, 0);
          gl.uniform4f(
            this.at(sheet, 'part'),
            1 - TAB_IN / page.w,
            1 + TAB_OUT / page.w,
            tab.top / page.h,
            (tab.top + TAB_H) / page.h,
          );
          gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
        }
        gl.disable(gl.POLYGON_OFFSET_FILL);
        continue;
      }
      // The board's edge is a stack of its outline between its two faces.
      gl.uniform1f(this.at(sheet, 'plain'), 1);
      gl.uniform3f(this.at(sheet, 'color'), 0.03, 0.14, 0.13);
      for (let i = 1; i < 8; i++) {
        gl.uniform1f(this.at(sheet, 'lift'), (BOARD * i) / 8);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.uniform1f(this.at(sheet, 'plain'), 0);
      gl.enable(gl.CULL_FACE);
      for (const [face, lift] of [
        [gl.BACK, 0],
        [gl.FRONT, BOARD],
      ] as const) {
        gl.cullFace(face);
        gl.uniform1f(this.at(sheet, 'lift'), lift);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.CULL_FACE);
    }
  }

  private cast(scene: Scene, side: 1 | -1) {
    if (!(side > 0 ? scene.right : scene.left)) return;
    const { gl, shade } = this;
    const { page } = scene;
    // Only the lowest sheet on a side throws a shadow that can be seen.
    const near = side > 0 ? scene.sheets.at(-1)! : scene.sheets[0]!;
    const bend = bendOf(near.flight);
    const reach = [0, 1].map((v) => {
      let far = 0;
      for (let i = 2; i <= 8; i++)
        far = Math.max(far, pointOf(bend, i / 8, v, page.w).x * side);
      return far / page.w;
    });
    const height = pointOf(bend, 1, 0.5, page.w).z / page.w;
    const up = Math.sin(near.flight.angle);
    // A sheet that stands beside a page, not over it, throws nothing on it.
    const over = Math.min(1, Math.max(0, ...reach) * 4);
    const strength = up * (2 - up) * over * over * (3 - 2 * over);
    const open = side > 0 ? near.flight.angle : Math.PI - near.flight.angle;
    gl.useProgram(shade);
    gl.uniform2f(this.at(shade, 'view'), this.width, this.height);
    gl.uniform2f(this.at(shade, 'origin'), scene.origin.x, scene.origin.y);
    gl.uniform2f(this.at(shade, 'page'), page.w, page.h);
    gl.uniform1f(this.at(shade, 'side'), side);
    gl.uniform2f(this.at(shade, 'reach'), reach[0]!, reach[1]!);
    gl.uniform1f(this.at(shade, 'near'), closed(open));
    gl.uniform1f(this.at(shade, 'height'), Math.max(0, height));
    gl.uniform1f(this.at(shade, 'strength'), strength);
    gl.uniform1f(this.at(shade, 'radius'), (13 * page.w) / 540);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }

  private destroy() {
    this.keep(new Set());
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
