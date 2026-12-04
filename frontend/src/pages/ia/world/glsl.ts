// The shaders of the model. LAND mirrors land.ts line for line: the same relief, evaluated by
// the graphics card for every pixel, which keeps the crests of the dunes razor sharp.

import { AWAY, RIGHT } from './geo'
import { CANYON, ELIM, PAN } from './land'

const f = (n: number) => n.toFixed(5)

const LAND = /* glsl */ `
const vec2 ELIM = vec2(${f(ELIM[0])}, ${f(ELIM[1])});
const vec2 CANYON = vec2(${f(CANYON[0])}, ${f(CANYON[1])});
const vec2 PAN = vec2(${f(PAN.x)}, ${f(PAN.z)});
const vec2 PAN_R = vec2(${f(PAN.across)}, ${f(PAN.deep)});
const vec2 RIGHT = vec2(${f(RIGHT[0])}, ${f(RIGHT[1])});
const vec2 AWAY = vec2(${f(AWAY[0])}, ${f(AWAY[1])});

float ridge(float t) {
  float u = fract(t);
  return u < .68 ? u / .68 : (1. - u) / .32;
}

// x: height in kilometres. y: how much of it is dune. z: depth into the canyon.
vec3 land(vec2 p) {
  float x = p.x, z = p.y;
  float n1 = sin(.9 * x + 1.7 * sin(.5 * z + 1.));
  float n2 = sin(.7 * z - 1.3 * sin(.6 * x + 2.));
  float h = .008 * (n1 + n2);

  float u = -.92 * x + .38 * z;
  float sea = smoothstep(1., 2.3, u + .3 * n1);
  float across = (.94 * x + .34 * z) / .78 + .4 * n2 + .2 * sin(1.9 * z + .4);
  float crest = pow(ridge(across), 1.3);
  float swell = .6 + .4 * sin(1.5 * z + 1.3 * n1 + .8 * across);
  float dune = sea * (.16 + .34 * smoothstep(1.5, 6., u)) * crest * swell;

  vec2 d = p - ELIM;
  float r = length(d);
  float spiral = 1. - abs(sin(1.5 * atan(d.y, d.x) + 1.8 * r + .5));
  float arms = 1. + (spiral - 1.) * smoothstep(.04, .34, r);
  float foot = 1. - smoothstep(.75, 1.15, r);
  dune += .5 * exp(-(r * r) / .6) * foot * (.42 + .58 * pow(arms, .8));

  h += dune;
  h *= smoothstep(.06, .4, length(p));

  float bed = CANYON.y + .16 * sin(2.3 * (x - CANYON.x)) + .05 * sin(6.1 * x);
  float reach = 1. - smoothstep(1.1, 1.7, abs(x - CANYON.x - .2));
  float cut = (1. - smoothstep(.02, .085, abs(z - bed))) * reach;
  h -= .11 * cut;

  return vec3(h, clamp((dune - .012) / .07, 0., 1.), cut);
}

float onPan(vec2 p) {
  return 1. - smoothstep(.72, 1., length(vec2(dot(p - PAN, RIGHT), dot(p - PAN, AWAY)) / PAN_R));
}
`

const GRAIN = /* glsl */ `
float grain(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float cloud(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(grain(i), grain(i + vec2(1., 0.)), f.x), mix(grain(i + vec2(0., 1.)), grain(i + vec2(1., 1.)), f.x), f.y);
}
float clouds(vec2 p) {
  return .5 * cloud(p) + .25 * cloud(p * 2.03 + 7.) + .125 * cloud(p * 4.1 + 13.) + .0625 * cloud(p * 8.3 + 5.);
}
`

// The air between the eye and the thing: far things fade into the haze, more so in a sandstorm.
const AIR = /* glsl */ `
uniform vec3 cameraPosition, uHaze, uSand;
uniform float uStorm, uHeight, uClear;
vec3 air(vec3 c, vec3 at) {
  float away = distance(cameraPosition, at);
  float veil = .88 * (1. - exp(-pow(away / (9.5 - 7.3 * uStorm), 1.7)));
  return mix(c, uHaze, max(veil, .3 * uStorm) * (1. - .85 * uClear)); // seen from the sky, the air is clear
}
// The foreground melts into the sand of the page below.
vec3 settle(vec3 c) {
  c = mix(c, uSand, smoothstep(.2, 0., gl_FragCoord.y / uHeight) * (1. - uClear));
  return c + (grain(gl_FragCoord.xy) - .5) * .034;
}
`

export const SKY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 position;
out vec2 vNdc;
void main() {
  vNdc = position;
  gl_Position = vec4(position, 0., 1.);
}
`

export const SKY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 colour;
uniform mat4 uUnproject;
uniform vec3 uEye, uTop, uMid, uLow, uSun, uFar, uHaze, uDisc;
uniform vec2 uFrame;
uniform float uNight, uMoon, uSpan, uTime;
${GRAIN}
void main() {
  vec4 far = uUnproject * vec4(vNdc, 1., 1.);
  vec3 dir = normalize(far.xyz / far.w - uEye);
  float up = dir.y;
  float bearing = atan(dir.z, dir.x);

  float k = clamp(up / uSpan, 0., 1.);
  vec3 c = mix(uLow, uMid, smoothstep(0., .55, k));
  c = mix(c, uTop, smoothstep(.3, 1., k));

  // The Milky Way and the stars, which twinkle.
  vec3 axis = normalize(vec3(.42, .46, -.78));
  float band = dot(dir, axis);
  float river = exp(-band * band / .016) * (.65 + .35 * sin(bearing * 9. + up * 30.));
  c += vec3(.8, .84, 1.) * .1 * river * uNight;
  vec2 cell = vec2(bearing, up) * 46.;
  vec2 id = floor(cell);
  float seed = grain(id);
  vec2 at = fract(cell) - .5 - (vec2(grain(id + 7.), grain(id + 13.)) - .5) * .7;
  float size = .035 + .06 * grain(id + 3.);
  float star = step(.8 - .12 * river, seed) * smoothstep(size, 0., length(at));
  float twinkle = .7 + .3 * sin(uTime * (1. + 3. * seed) + seed * 40.);
  c += vec3(1., .97, .9) * star * twinkle * uNight * smoothstep(.0, .04, up);

  // Now and then, a shooting star.
  float round = floor(uTime / 8.);
  float life = fract(uTime / 8.) / .09;
  if (life < 1.) {
    vec2 here = vec2(bearing, up);
    vec2 head = vec2(mix(uFrame.x, uFrame.y, .15 + .7 * grain(vec2(round, 1.))), uSpan * (.55 + .4 * grain(vec2(round, 2.))));
    vec2 run = vec2(grain(vec2(round, 3.)) < .5 ? .11 : -.11, -.04);
    head += run * life;
    vec2 tail = head - run * .35;
    float t = clamp(dot(here - tail, head - tail) / dot(head - tail, head - tail), 0., 1.);
    float line = smoothstep(.0022, 0., length(here - mix(tail, head, t)));
    c += vec3(1., .97, .9) * line * t * (1. - life) * uNight;
  }

  // The sun, or the moon with its seas.
  float away = acos(clamp(dot(dir, uDisc), -1., 1.));
  float radius = .056;
  float corona = exp(-pow(away / (radius * 3.4), 2.));
  c = mix(c, uSun, (.34 - .2 * uMoon) * corona);

  // High, thin clouds drifting; they catch the colour of the sun when it is near them.
  float veil = smoothstep(.5, .8, clouds(vec2(bearing * 2.4 + uTime * .006, up * 24.)));
  veil *= smoothstep(.025, .08, up) * smoothstep(uSpan * 1.1, uSpan * .4, up);
  vec3 lining = mix(mix(uLow, vec3(1.), .4 - .3 * uNight), uSun, .6 * exp(-away * away * 5.));
  c = mix(c, lining, veil * (.6 - .42 * uNight));
  float disc = smoothstep(radius + .0012, radius - .0012, away);
  vec3 face = uSun;
  if (uMoon > .5) {
    vec3 east = normalize(cross(vec3(0., 1., 0.), uDisc));
    vec3 north = cross(uDisc, east);
    vec2 q = vec2(dot(dir, east), dot(dir, north)) / radius;
    float seas = smoothstep(.3, .22, length(q - vec2(-.25, .22))) + smoothstep(.2, .14, length(q - vec2(.32, -.1)))
      + smoothstep(.15, .1, length(q - vec2(-.05, -.42)));
    face = mix(uSun, uSun * vec3(.86, .84, .78), clamp(seas, 0., 1.));
  }
  c = mix(c, face, disc);

  // Far dunes on the horizon, washed by the air; the sun sets behind them.
  float skyline = .011 + .009 * sin(bearing * 9. + 1.) + .005 * sin(bearing * 23. + 2.);
  c = mix(c, mix(uFar, uLow, .28), smoothstep(skyline + .0012, skyline - .0012, up));
  if (up < 0.) c = uHaze;

  // What shines enough to send rays and a glow through the air (see the lens below).
  float shine = (disc * .85 + corona * .35) * (1. - .55 * uMoon) * step(skyline, up);
  colour = vec4(c, shine);
}
`

export const LAND_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 position;
in float cell;
uniform mat4 viewMatrix, projectionMatrix;
out vec3 vAt;
${LAND}
void main() {
  // The mesh is coarser than the crests are sharp: it takes the relief averaged over one cell,
  // which keeps the skylines smooth. The sharpness comes back in the shading, pixel by pixel.
  vec2 dx = vec2(cell, 0.), dz = vec2(0., cell);
  float h = .25 * (land(position + dx).x + land(position - dx).x + land(position + dz).x + land(position - dz).x);
  vAt = vec3(position.x, h, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.);
}
`

export const LAND_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vAt;
out vec4 colour;
uniform vec3 uLight, uLit, uShade, uPan, uSun;
uniform float uSteps;
${LAND}
${GRAIN}
${AIR}
void main() {
  vec2 p = vAt.xz;
  float e = clamp(.7 * length(fwidth(p)), .003, .06);
  vec3 here = land(p);
  vec3 n = normalize(vec3(here.x - land(p + vec2(e, 0.)).x, e, here.x - land(p + vec2(0., e)).x));
  // Wind ripples: fine waves in the sand near the eye, which catch the light like the dunes do.
  float away = distance(cameraPosition, vAt);
  float near = 1. - smoothstep(.45, 2.4, away);
  float wavelet = dot(p, vec2(.94, .34)) * 620. + 4. * sin(p.y * 31. + p.x * 9.);
  n = normalize(n + vec3(.94, 0., .34) * cos(wavelet) * .2 * near * (1. - here.z));
  float facing = dot(n, uLight);

  // Shadows cast by the relief: walk toward the light and see whether a dune stands in the way.
  float open = 1.;
  vec2 toLight = normalize(uLight.xz);
  float rise = uLight.y / max(length(uLight.xz), .0001);
  float t = .02;
  // No need to look for a shadow on a face that already turns its back to the light.
  for (int i = 0; i < 10; i++) {
    if (float(i) >= uSteps || facing <= 0. || open <= 0.) break;
    float clear = here.x + rise * t + .003 - land(p + toLight * t).x;
    open = min(open, 9. * clear / t);
    t *= 1.55;
  }
  float lit = smoothstep(.0, .14, facing) * clamp(open, 0., 1.);

  float pan = onPan(p) * (1. - here.y);
  vec3 bright = mix(mix(uSand, uLit, here.y), uPan, pan);
  vec3 dark = mix(mix(mix(uSand, uShade, .5), uShade, here.y), mix(uPan, uShade, .45), pan);
  dark = mix(dark, uShade * .72, here.z);
  // A little sky light on the faces that look up, so shaded dunes keep their volume.
  dark *= .86 + .2 * n.y;
  bright *= .93 + .1 * clamp(facing, 0., 1.);
  vec3 c = mix(dark, bright, lit);

  // Darker patches on the plain, and grains that glint as the eye moves.
  float patches = sin(p.x * 7. + 2. * sin(p.y * 5.)) * sin(p.y * 6.3 + 1.);
  c *= 1. - .03 * (.5 + .5 * patches) * (1. - here.y);
  vec3 toEye = normalize(cameraPosition - vAt);
  float glint = step(.9955, fract(grain(floor(p * 1700.)) + dot(toEye, vec3(5., 3., 4.)) * 2.));
  c += uSun * glint * lit * near * .45;

  // A thread of light along the crests, where the lit face meets the shaded one.
  float crest = (1. - smoothstep(.0, .05, abs(facing - .07))) * here.y;
  c = mix(c, mix(uLit, uSun, .45), .3 * crest * clamp(open, 0., 1.));

  colour = vec4(settle(air(c, vAt)), 0.);
}
`

export const PIECE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec3 position, normal, colour;
in vec2 joint;
in float glow, ground, wave;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uTime, uWind, uGait;
out vec3 vAt, vNormal, vColour;
out float vGlow, vLift;
void main() {
  vec3 p = position;
  if (abs(joint.x) > 1.5) {
    p.y += abs(p.x - joint.y) * .9 * sin(uTime * 9. + joint.y * 90.); // a wing beats, each bird in its own time
  } else if (joint.x != 0.) {
    // A leg or an arm swings from its hinge while the explorer walks.
    float swing = .6 * sin(uTime * 7.5) * joint.x * uGait;
    vec2 q = vec2(p.y - joint.y, p.z);
    p.y = joint.y + q.x * cos(swing) - q.y * sin(swing);
    p.z = q.x * sin(swing) + q.y * cos(swing);
  }
  vec4 at = modelMatrix * vec4(p, 1.);
  // The wind: leaves and grass sway, cloth and flames flutter.
  float beat = wave < 0. ? sin(uTime * 9. + at.x * 160. + at.y * 90.) : sin(uTime * 2.1 + at.x * 30. + at.z * 17.);
  at.xz += vec2(.94, .34) * abs(wave) * beat * (.45 + 1.3 * uWind);
  if (wave < 0.) at.y += abs(wave) * .6 * sin(uTime * 11. + at.x * 120.);
  vLift = at.y - (modelMatrix * vec4(0., ground, 0., 1.)).y;
  vAt = at.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vColour = colour;
  vGlow = glow;
  gl_Position = projectionMatrix * viewMatrix * at;
}
`

export const PIECE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vAt, vNormal, vColour;
in float vGlow, vLift;
out vec4 colour;
uniform vec3 uLight, uTint, uShade, uSun;
uniform float uNight;
${GRAIN}
${AIR}
void main() {
  vec3 n = normalize(vNormal);
  float lit = smoothstep(-.05, .25, dot(n, uLight));
  vec3 c = vColour * uTint * mix(.68, 1., lit);
  c = mix(mix(c, uShade, .22), c, lit);
  c *= mix(.74, 1., smoothstep(0., .022, vLift)); // darker where the piece meets the ground
  // Against the light, a thread of sun runs along the edges.
  float edge = pow(1. - abs(dot(n, normalize(cameraPosition - vAt))), 3.);
  c += uSun * edge * (.22 - .15 * uNight) * smoothstep(-.3, .5, dot(n, uLight));
  float shine = vGlow * (.3 + .7 * uNight);
  c = mix(c, vColour, shine); // lamps and flames keep their own light
  colour = vec4(air(c, vAt) + (grain(gl_FragCoord.xy) - .5) * .034, shine * .8);
}
`

// The shadow of a piece: the piece itself, laid flat on the ground away from the light.
export const SHADOW_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec3 position;
in float ground, shade;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 uLight;
out vec3 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.);
  float base = (modelMatrix * vec4(0., ground, 0., 1.)).y;
  float fall = (at.y - base) / max(uLight.y, .2);
  vAt = shade * vec3(at.x - uLight.x * fall, base + .002, at.z - uLight.z * fall);
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.);
  gl_Position.z -= .0004 * gl_Position.w;
}
`

export const SHADOW_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vAt;
out vec4 colour;
uniform vec3 uShade;
${GRAIN}
${AIR}
void main() {
  colour = vec4(settle(air(mix(uSand, uShade, .7) * .9, vAt)), 1.);
}
`

// Lamps at night: a soft halo that always faces the eye.
export const HALO_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec3 position;
in vec2 corner;
in vec4 look;
uniform mat4 viewMatrix, projectionMatrix;
out vec2 vCorner;
out vec3 vColour;
void main() {
  // A positive size faces the eye (a halo); a negative one lies on the ground (a pool of light).
  vec4 eye = viewMatrix * vec4(position + (look.a < 0. ? vec3(corner.x, 0., corner.y) * -look.a : vec3(0.)), 1.);
  eye.xy += corner * max(look.a, 0.);
  vCorner = corner;
  vColour = look.rgb;
  gl_Position = projectionMatrix * eye;
}
`

export const HALO_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vCorner;
in vec3 vColour;
out vec4 colour;
uniform float uNight, uTime;
void main() {
  float flicker = .9 + .1 * sin(uTime * 7.) * sin(uTime * 3.1);
  float power = pow(max(0., 1. - length(vCorner)), 2.4) * uNight * flicker;
  colour = vec4(vColour * power, power * .5);
}
`

// A request on the track, and the flash of the gate that takes it in or throws it back: a disc
// of light that always faces the eye, as readable at noon as at night.
export const ORB_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec3 position;
in vec2 corner;
in vec4 look;
in float fade, kind;
uniform mat4 viewMatrix, projectionMatrix;
out vec2 vCorner;
out vec3 vColour;
out float vFade, vKind;
void main() {
  // A ring lies on the ground and spreads; a light or a spark faces the eye.
  bool ring = kind > .5;
  vec4 eye = viewMatrix * vec4(position + (ring ? vec3(corner.x, 0., corner.y) * look.a : vec3(0.)), 1.);
  if (!ring) eye.xy += corner * look.a;
  vCorner = corner;
  vColour = look.rgb;
  vFade = fade;
  vKind = kind;
  gl_Position = projectionMatrix * eye;
}
`

export const ORB_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vCorner;
in vec3 vColour;
in float vFade, vKind;
out vec4 colour;
void main() {
  float r = length(vCorner);
  if (vKind > .5) {
    colour = vec4(vColour, smoothstep(.1, 0., abs(r - .86)) * vFade);
    return;
  }
  float core = smoothstep(.46, .38, r);
  float halo = .55 * pow(max(0., 1. - r), 2.);
  colour = vec4(mix(vColour, vec3(1.), .55 * smoothstep(.3, .0, r)), max(core, halo) * vFade);
}
`

// Sand blown off the crests of the dunes: each grain leaves a crest, rides the wind and falls.
export const DRIFT_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec3 position;
in vec4 seed; // when it leaves, how fast, how far, how big
uniform mat4 viewMatrix, projectionMatrix;
uniform float uTime, uWind, uStorm, uPx, uNight;
out float vFade;
void main() {
  float age = fract(uTime * (.1 + .22 * seed.y) * (.5 + 1.6 * uWind) + seed.x);
  vec3 p = position;
  p.xz += vec2(.94, .34) * age * seed.z * (.5 + 1.2 * uWind);
  p.y += .022 * sin(age * 3.1416) * seed.w - .012 * age * age;
  vFade = sin(age * 3.1416) * (.3 + .9 * uWind + uStorm) * (1. - .6 * uNight);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  gl_PointSize = clamp(uPx * (.005 + .012 * seed.w) / gl_Position.w, 1., 12.);
}
`

export const DRIFT_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in float vFade;
out vec4 colour;
uniform vec3 uStreak, uSun;
void main() {
  float soft = smoothstep(1., .1, length(gl_PointCoord * 2. - 1.));
  colour = vec4(mix(uStreak, uSun, .45), soft * vFade * .36);
}
`

// The lens. First, what shines is spread into a glow and drawn out into rays toward the sun.
export const LENS_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 position, uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0., 1.);
}
`

export const RAYS_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 colour;
uniform sampler2D tScene;
uniform vec2 uSunAt, uTexel;
uniform float uRays;
void main() {
  vec2 stride = (uSunAt - vUv) / 28. * .92;
  vec2 uv = vUv;
  vec3 rays = vec3(0.);
  float weight = 1.;
  for (int i = 0; i < 28; i++) {
    vec4 there = texture(tScene, uv);
    rays += there.rgb * there.a * weight;
    weight *= .95;
    uv += stride;
  }
  vec3 glow = vec3(0.);
  for (int i = 0; i < 12; i++) {
    float turn = float(i) * 2.39996;
    vec4 there = texture(tScene, vUv + vec2(cos(turn), sin(turn)) * uTexel * (3. + 2.2 * float(i)));
    glow += there.rgb * there.a;
  }
  colour = vec4(rays / 28. * 1.7 * uRays + glow / 12. * .7, 1.);
}
`

// Then the picture itself: a miniature lens that keeps the subject sharp and softens what is
// nearer or farther, the glow and the rays laid over it, warmer contrast, darker corners. The
// bottom edge is left untouched so it still melts into the page.
export const LENS_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 colour;
uniform sampler2D tScene, tGlow;
uniform vec2 uTexel;
uniform float uFocus, uBlur, uTime, uHeat, uHorizon;
void main() {
  vec2 uv = vUv;
  uv.x += uHeat * .0016 * sin(uv.y * 380. + uTime * 5.) * smoothstep(.07, 0., abs(uv.y - uHorizon));
  float radius = uBlur * smoothstep(.1, .55, abs(uv.y - uFocus));
  vec3 c = texture(tScene, uv).rgb;
  for (int i = 0; i < 8; i++) {
    float turn = float(i) * 2.39996;
    c += texture(tScene, uv + vec2(cos(turn), sin(turn)) * uTexel * radius * sqrt((float(i) + 1.) / 8.)).rgb;
  }
  c /= 9.;
  // The glow is laid over like light on a screen: it brightens without ever burning the colours.
  vec3 light = min(texture(tGlow, uv).rgb, 1.);
  c = clamp(c + light * (1. - c), 0., 1.);
  vec3 graded = mix(c, c * c * (3. - 2. * c), .32);
  float grey = dot(graded, vec3(.299, .587, .114));
  graded = mix(vec3(grey), graded, 1.14);
  graded *= mix(.7, 1., smoothstep(1.2, .45, length((vUv - vec2(.5, .6)) * vec2(1.05, 1.5))));
  colour = vec4(mix(c, graded, smoothstep(.02, .16, vUv.y)), 1.);
}
`

// Sand carried by the wind across the whole picture: a few threads on a calm day, a veil in a storm.
export const DUST_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 colour;
uniform vec3 uStreak;
uniform float uTime, uWind, uStorm, uNight, uClear;
${GRAIN}
void main() {
  vec2 uv = vNdc * .5 + .5;
  float low = smoothstep(.66, .28, uv.y);
  float row = floor(uv.y * 46.);
  float speed = (.02 + .22 * uWind) * (.6 + .8 * grain(vec2(row, 3.)));
  float x = fract(uv.x * (.6 + grain(vec2(row, 9.))) + uTime * speed + grain(vec2(row, 1.)));
  float thread = smoothstep(.0, .1, x) * smoothstep(.34, .1, x) * smoothstep(.5, .2, abs(fract(uv.y * 46.) - .5));
  float chosen = step(.9 - .55 * uStorm - .12 * uWind, grain(vec2(row, 5.)));
  float a = thread * chosen * low * (.1 + .12 * uWind + .3 * uStorm) * (1. - .6 * uNight) + .22 * uStorm * smoothstep(.9, .2, uv.y);
  colour = vec4(uStreak, a * (1. - uClear));
}
`
