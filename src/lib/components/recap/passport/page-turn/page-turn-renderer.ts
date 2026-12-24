import { COVER_OVERHANG } from '#lib/components/recap/passport/passport-design.ts';

import { bendOf, EYE, pointOf } from './page-geometry';
import type { TurningPage } from './page-turn-physics';
import { TAB_H, TAB_IN, TAB_OUT } from './section-tabs';
import { SHEET, PAPER, SHADOW, SHADE } from './shaders';

/*
 * Draws the sheets in the air, and the shade they cast, on a canvas over the
 * book. A page lying down is flat at depth zero, where the view is one to one,
 * so a sheet leaves and lands exactly on the picture underneath.
 */

/*
 * Less light reaches the fold the further two facing pages have closed. Open
 * flat it is none, so a sheet leaves and lands without a change.
 */
const closed = (between: number) => Math.max(0, 1 - between / Math.PI) ** 1.4;

const COLUMNS = 44;
const ROWS = 14;

const BOARD = 5;

export type Sheet = {
  turn: TurningPage;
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

export class PageTurnRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly sheet: WebGLProgram;
  private readonly shade: WebGLProgram;
  private readonly textures = new Map<HTMLCanvasElement, WebGLTexture>();
  private readonly blank: WebGLTexture;
  private readonly grid: WebGLVertexArrayObject;
  private readonly spots = new Map<string, WebGLUniformLocation | null>();
  private readonly anisotropy: EXT_texture_filter_anisotropic | null;
  private readonly count = 0;
  private width = 0;
  private height = 0;

  private static spare: PageTurnRenderer | null = null;

  /*
   * One renderer serves every opening of the book. Browsers allow a page few
   * contexts, and WebKit counts a released one until it is collected, so a new
   * one each time could cost the map above its own.
   */
  static take() {
    const spare = PageTurnRenderer.spare;
    PageTurnRenderer.spare = null;
    return spare && !spare.gl.isContextLost()
      ? spare
      : PageTurnRenderer.create();
  }

  /** Hands it back, without its pages, for the next opening. */
  release() {
    this.keep(new Set());
    this.clear();
    this.canvas.remove();
    PageTurnRenderer.spare = this;
  }

  /** Lets the spare one go, when the page with the book does. */
  static retire() {
    PageTurnRenderer.spare?.destroy();
    PageTurnRenderer.spare = null;
  }

  private static create() {
    const canvas = document.createElement('canvas');
    canvas.className = 'page-turn';
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    try {
      return gl && new PageTurnRenderer(canvas, gl);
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

  private uniform(program: WebGLProgram, name: string) {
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
    gl.uniform2f(this.uniform(sheet, 'view'), this.width, this.height);
    gl.uniform2f(this.uniform(sheet, 'origin'), origin.x, origin.y);
    gl.uniform1f(this.uniform(sheet, 'eye'), page.h * EYE);
    gl.uniform1i(this.uniform(sheet, 'front'), 0);
    gl.uniform1i(this.uniform(sheet, 'back'), 1);
    scene.sheets.forEach((current, index) =>
      this.drawSheet(scene, current, index),
    );
  }

  private drawSheet(scene: Scene, current: Sheet, index: number) {
    const { gl, sheet } = this;
    const { page } = scene;

    const { angle, bend, twist, grip } = bendOf(current.turn);
    const before = scene.sheets[index - 1]?.turn.angle ?? Math.PI;
    const after = scene.sheets[index + 1]?.turn.angle ?? 0;
    gl.uniform2f(
      this.uniform(sheet, 'near'),
      closed(before - angle),
      closed(angle - after),
    );
    const board = current.turn.rigid;
    this.use(current.back, 1);
    this.use(current.front, 0);
    gl.uniform4f(this.uniform(sheet, 'shape'), angle, bend, twist, grip);
    gl.uniform2f(
      this.uniform(sheet, 'page'),
      page.w + (board ? COVER_OVERHANG : 0),
      page.h + (board ? COVER_OVERHANG * 2 : 0),
    );
    gl.uniform1f(this.uniform(sheet, 'thick'), board ? BOARD : 0);
    gl.uniform1f(this.uniform(sheet, 'solid'), board ? 1 : 0);
    gl.uniform1f(this.uniform(sheet, 'plain'), 0);
    gl.uniform4f(this.uniform(sheet, 'part'), 0, 1, 0, 1);
    if (board) this.drawCover();
    else this.drawPage(current.tabs, page);
  }
  private drawPage(tabs: Sheet['tabs'], page: Scene['page']) {
    const { gl, sheet } = this;
    gl.uniform1f(this.uniform(sheet, 'lift'), 0);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    // Always behind its own sheet where the two overlap.
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 2);
    gl.uniform2f(this.uniform(sheet, 'near'), 0, 0);
    for (const tab of tabs) {
      this.use(tab.back, 1);
      this.use(tab.front, 0);
      gl.uniform4f(
        this.uniform(sheet, 'part'),
        1 - TAB_IN / page.w,
        1 + TAB_OUT / page.w,
        tab.top / page.h,
        (tab.top + TAB_H) / page.h,
      );
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  private drawCover() {
    const { gl, sheet } = this;
    // The board's edge is a stack of its outline between its two faces.
    gl.uniform1f(this.uniform(sheet, 'plain'), 1);
    gl.uniform3f(this.uniform(sheet, 'color'), 0.03, 0.14, 0.13);
    for (let i = 1; i < 8; i++) {
      gl.uniform1f(this.uniform(sheet, 'lift'), (BOARD * i) / 8);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.uniform1f(this.uniform(sheet, 'plain'), 0);
    gl.enable(gl.CULL_FACE);
    for (const [face, lift] of [
      [gl.BACK, 0],
      [gl.FRONT, BOARD],
    ] as const) {
      gl.cullFace(face);
      gl.uniform1f(this.uniform(sheet, 'lift'), lift);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.CULL_FACE);
  }

  private cast(scene: Scene, side: 1 | -1) {
    if (!(side > 0 ? scene.right : scene.left)) return;
    const { gl, shade } = this;
    const { page } = scene;
    // Only the lowest sheet on a side throws a shadow that can be seen.
    const near = side > 0 ? scene.sheets.at(-1)! : scene.sheets[0]!;
    const bend = bendOf(near.turn);
    const reach = [0, 1].map((v) => {
      let far = 0;
      for (let i = 2; i <= 8; i++)
        far = Math.max(far, pointOf(bend, i / 8, v, page.w).x * side);
      return far / page.w;
    });
    const height = pointOf(bend, 1, 0.5, page.w).z / page.w;
    const lift = Math.sin(near.turn.angle);
    // A sheet that stands beside a page, not over it, throws nothing on it.
    const over = Math.min(1, Math.max(0, ...reach) * 4);
    const strength = lift * (2 - lift) * over * over * (3 - 2 * over);
    const open = side > 0 ? near.turn.angle : Math.PI - near.turn.angle;
    gl.useProgram(shade);
    gl.uniform2f(this.uniform(shade, 'view'), this.width, this.height);
    gl.uniform2f(this.uniform(shade, 'origin'), scene.origin.x, scene.origin.y);
    gl.uniform2f(this.uniform(shade, 'page'), page.w, page.h);
    gl.uniform1f(this.uniform(shade, 'side'), side);
    gl.uniform2f(this.uniform(shade, 'reach'), reach[0]!, reach[1]!);
    gl.uniform1f(this.uniform(shade, 'near'), closed(open));
    gl.uniform1f(this.uniform(shade, 'height'), Math.max(0, height));
    gl.uniform1f(this.uniform(shade, 'strength'), strength);
    gl.uniform1f(this.uniform(shade, 'radius'), (13 * page.w) / 540);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }

  private destroy() {
    this.keep(new Set());
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
