/* Extended AnatomyModel (adapted from open-anatomy-3d-react, MIT License):
   - Whole-body systemic Fresnel alert shading on the skin mesh for heat_exhaustion, heatstroke, dehydration, anaphylaxis
   - Severity-colored structure highlights (#ef4444 critical, #f59e0b warning, #38bdf8 selected)
   - Selective visibility so highlighted/selected structures stay visible even when their layer is off
   - 12 joint hotspot anchors from open-anatomy-3d catalog.json + 3D->2D callout projection */

import { ANATOMY_BY_KEY, ANATOMY_STRUCTURES, type AnatomySex, jointAnchor } from 'open-anatomy-3d'
import {
  Box3,
  type Camera,
  Color,
  Group,
  type Intersection,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { type Highlight, LAYER_LABEL, type Layers, type MeshSystem, structureLabel } from './anatomyCatalog'

const SYSTEM_MATERIAL: Record<Exclude<MeshSystem, 'skin' | 'joints'>, { color: string; opacity: number; roughness: number }> = {
  skeleton: { color: '#efe6d2', opacity: 0.55, roughness: 0.7 },
  muscles: { color: '#b5463d', opacity: 0.85, roughness: 0.6 },
  organs: { color: '#c96f5d', opacity: 1, roughness: 0.45 },
  vessels: { color: '#c0392b', opacity: 1, roughness: 0.35 },
  nerves: { color: '#f2c14e', opacity: 1, roughness: 0.5 },
}

export const TONE = {
  warning: new Color('#f59e0b'),
  critical: new Color('#ef4444'),
  selected: new Color('#38bdf8'),
}
const HOVER = new Color('#ff7a2f')

const SYSTEMIC_COLOR: Record<string, Color> = {
  heat_exhaustion: new Color('#f59e0b'),
  dehydration: new Color('#fb923c'),
  heatstroke: new Color('#ef4444'),
  anaphylaxis: new Color('#f43f5e'),
}

export type CalloutPin = {
  key: string
  label: string
  tone: 'critical' | 'warning' | 'selected'
  x: number
  y: number
}

// Translucent skin with a Fresnel rim; uAlertMix tints it for systemic whole-body alerts.
export function makeSkinMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new Color('#e9b596') },
      uRim: { value: new Color('#d98c6a') },
      uAlertColor: { value: TONE.warning.clone() },
      uAlertMix: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uRim;
      uniform vec3 uAlertColor;
      uniform float uAlertMix;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.1);
        vec3 col = mix(mix(uColor, uRim, rim), uAlertColor, uAlertMix * (0.35 + 0.65 * rim));
        float light = 0.75 + 0.25 * max(dot(normalize(vNormal), normalize(vec3(0.3, 0.6, 0.8))), 0.0);
        float alpha = (0.07 + 0.5 * rim) + uAlertMix * (0.12 + 0.28 * rim);
        gl_FragColor = vec4(col * light, min(alpha, 0.88));
      }
    `,
  })
}

export type Part = {
  key: string
  system: MeshSystem
  meshes: Mesh[]
  materials: MeshStandardMaterial[]
  center: Vector3
}
export type Model = {
  root: Object3D
  parts: Map<string, Part>
  groups: Map<MeshSystem, Object3D>
  skin: ShaderMaterial
}

const noRaycast = () => {}

function computeCenter(meshes: Mesh[], fallback?: Vector3): Vector3 {
  if (fallback) return fallback
  const box = new Box3()
  for (const m of meshes) box.expandByObject(m)
  if (box.isEmpty()) return new Vector3(0, 0.9, 0)
  return box.getCenter(new Vector3())
}

// Gives every mesh of the glTF scene its material, structure key, and adds the 12 joint hotspots.
export function prepareModel(root: Object3D, sex: AnatomySex = 'male'): Model {
  const parts = new Map<string, Part>()
  const groups = new Map<MeshSystem, Object3D>()
  const skin = makeSkinMaterial()

  root.traverse((obj) => {
    if (obj.parent === root && obj.name in LAYER_LABEL) groups.set(obj.name as MeshSystem, obj)
    if (!(obj instanceof Mesh)) return
    let owner: Object3D | null = obj
    while (owner && !ANATOMY_BY_KEY[owner.name]) owner = owner.parent
    if (!owner) return
    const info = ANATOMY_BY_KEY[owner.name]
    const system = info.system as MeshSystem
    obj.userData.anatomyKey = info.key
    obj.userData.system = system
    const part = parts.get(info.key) ?? { key: info.key, system, meshes: [], materials: [], center: new Vector3() }
    parts.set(info.key, part)
    part.meshes.push(obj)
    if (system === 'skin') {
      obj.material = skin
      obj.raycast = noRaycast
      obj.renderOrder = 10
      return
    }
    const base = SYSTEM_MATERIAL[system as Exclude<MeshSystem, 'skin' | 'joints'>]
    const mat = new MeshStandardMaterial({
      color: new Color(info.color ?? base.color),
      roughness: base.roughness,
      metalness: 0,
      transparent: base.opacity < 1,
      opacity: base.opacity,
      depthWrite: base.opacity >= 1,
    })
    obj.material = mat
    part.materials.push(mat)
  })

  // Create joint hotspot spheres from open-anatomy-3d catalog anchors
  let jointsGroup = groups.get('joints')
  if (!jointsGroup) {
    jointsGroup = new Group()
    jointsGroup.name = 'joints'
    root.add(jointsGroup)
    groups.set('joints', jointsGroup)
  }
  const jointGeom = new SphereGeometry(0.022, 16, 16)
  for (const structure of ANATOMY_STRUCTURES) {
    if (structure.system !== 'joints') continue
    const anchor = jointAnchor(structure, sex)
    if (!anchor) continue
    const mat = new MeshStandardMaterial({
      color: new Color(structure.color),
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
    const marker = new Mesh(jointGeom, mat)
    marker.name = structure.key
    marker.position.set(anchor[0], anchor[1], anchor[2])
    marker.userData.anatomyKey = structure.key
    marker.userData.system = 'joints'
    marker.renderOrder = 8
    jointsGroup.add(marker)
    parts.set(structure.key, {
      key: structure.key,
      system: 'joints',
      meshes: [marker],
      materials: [mat],
      center: new Vector3(anchor[0], anchor[1], anchor[2]),
    })
  }

  root.updateMatrixWorld(true)
  for (const part of parts.values()) {
    if (part.system !== 'joints') part.center = computeCenter(part.meshes)
  }

  return { root, parts, groups, skin }
}

function isForced(partKey: string, highlight: Highlight) {
  return highlight.keys.has(partKey) || highlight.selectedKey === partKey
}

// Layer toggles with selective visibility: alerted or selected structures stay visible when their system is off.
export function applyLayers(model: Model, layers: Layers, highlight: Highlight) {
  const skinOn = layers.skin || highlight.wholeBody !== null
  for (const [system, group] of model.groups) {
    const forced = [...model.parts.values()].some((p) => p.system === system && isForced(p.key, highlight))
    group.visible = system === 'skin' ? skinOn : layers[system] || forced
  }
  for (const part of model.parts.values()) {
    const visible = part.system === 'skin' ? skinOn : layers[part.system] || isForced(part.key, highlight)
    for (const mesh of part.meshes) mesh.visible = visible
  }
}

function systemicColor(highlight: Highlight): Color {
  const types = highlight.systemicTypes ?? []
  for (const key of ['heatstroke', 'anaphylaxis', 'heat_exhaustion', 'dehydration']) {
    if (types.includes(key)) return SYSTEMIC_COLOR[key]
  }
  return highlight.wholeBody ? TONE[highlight.wholeBody] : TONE.warning
}

// One animation frame: pulsing emissive glow on alerted/selected structures and whole-body Fresnel skin shading.
export function applyFrame(model: Model, highlight: Highlight, t: number, hovered: string | null = null) {
  const pulse = 0.42 + 0.28 * Math.sin(t * 3.6)
  const skin = model.skin.uniforms
  if (highlight.wholeBody) {
    skin.uAlertColor.value.copy(systemicColor(highlight))
    const base = highlight.wholeBody === 'critical' ? 0.65 : 0.45
    skin.uAlertMix.value = base + 0.28 * (0.5 + 0.5 * Math.sin(t * 3.8))
  } else {
    skin.uAlertMix.value = 0
  }

  for (const part of model.parts.values()) {
    if (part.system === 'skin') continue
    const flag = highlight.keys.get(part.key)
    const selected = part.key === highlight.selectedKey
    const isHovered = part.key === hovered
    const lit = flag !== undefined || selected || isHovered
    const baseOpacity = part.system === 'joints' ? 0.88 : SYSTEM_MATERIAL[part.system].opacity
    const opacity = lit ? 1 : baseOpacity

    if (part.system === 'joints') {
      const scale = flag ? 1.35 + 0.15 * Math.sin(t * 4) : selected ? 1.3 : isHovered ? 1.25 : 1
      for (const mesh of part.meshes) mesh.scale.setScalar(scale)
    }

    for (const mat of part.materials) {
      if (isHovered) {
        mat.emissive.copy(HOVER)
        mat.emissiveIntensity = 0.78
      } else if (flag) {
        mat.emissive.copy(TONE[flag])
        mat.emissiveIntensity = pulse
      } else if (selected) {
        mat.emissive.copy(TONE.selected)
        mat.emissiveIntensity = 0.72
      } else {
        mat.emissiveIntensity = 0
      }
      if (mat.opacity !== opacity) {
        mat.opacity = opacity
        mat.transparent = opacity < 1
        mat.depthWrite = opacity >= 1
        mat.needsUpdate = true
      }
    }
  }
}

// Nearest visible structure under the pointer; organs and joints win over enclosing shells.
export function pick(hits: Intersection[]): string | null {
  const visible = hits.filter((h) => h.object.visible && h.object.userData.system && h.object.userData.system !== 'skin')
  const priority = visible.find((h) => h.object.userData.system === 'joints' || h.object.userData.system === 'organs')
  return (priority ?? visible[0])?.object.userData.anatomyKey ?? null
}

// Project highlighted and selected 3D structures to 2D canvas pixel coordinates for CalloutOverlay pins.
export function projectCallouts(
  model: Model,
  camera: Camera,
  width: number,
  height: number,
  highlight: Highlight,
): CalloutPin[] {
  if (!width || !height) return []
  const targets = new Map<string, 'critical' | 'warning' | 'selected'>()
  for (const [key, sev] of highlight.keys) targets.set(key, sev)
  if (highlight.selectedKey && !targets.has(highlight.selectedKey)) {
    targets.set(highlight.selectedKey, 'selected')
  }
  const pins: CalloutPin[] = []
  const vec = new Vector3()
  for (const [key, tone] of targets) {
    const part = model.parts.get(key)
    if (!part || part.system === 'skin') continue
    vec.copy(part.center).project(camera)
    if (vec.z < -1 || vec.z > 1) continue
    const x = ((vec.x + 1) / 2) * width
    const y = ((-vec.y + 1) / 2) * height
    if (x < 0 || x > width || y < 0 || y > height) continue
    pins.push({ key, label: structureLabel(key), tone, x, y })
    if (pins.length >= 6) break
  }
  return pins
}

export { structureLabel }
