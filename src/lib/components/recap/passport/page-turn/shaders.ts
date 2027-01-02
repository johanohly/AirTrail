export const SHEET = `#version 300 es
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

export const PAPER = `#version 300 es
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

export const SHADOW = `#version 300 es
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

export const SHADE = `#version 300 es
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
