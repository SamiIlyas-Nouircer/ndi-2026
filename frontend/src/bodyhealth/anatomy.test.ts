import { ANATOMY_BY_KEY, ANATOMY_STRUCTURES } from 'open-anatomy-3d'
import { BoxGeometry, Group, type Intersection, Mesh, MeshStandardMaterial, PerspectiveCamera, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_LAYERS,
  SYSTEMS,
  ZONE_STRUCTURES,
  hasWebGL,
  highlightsFor,
  searchCatalog,
  structureDetails,
} from './anatomy'
import { frenchLabel } from './anatomyLabels'
import { applyFrame, applyLayers, pick, prepareModel, projectCallouts, structureLabel } from './anatomyModel'

// The glTF layout of open-anatomy-3d: one group per system, a node per structure, meshes under it.
function fakeGltf() {
  const root = new Group()
  const tree: Record<string, string[]> = {
    skin: ['skin'],
    organs: ['heart', 'brain', 'lung_l', 'lung_r'],
    skeleton: ['forearm_l', 'femur_l'],
    muscles: ['shin_muscles_l'],
    vessels: ['arteries_arm_l'],
    nerves: [],
  }
  for (const [system, keys] of Object.entries(tree)) {
    const group = new Group()
    group.name = system
    root.add(group)
    for (const key of keys) {
      const node = new Group()
      node.name = key
      node.add(new Mesh(new BoxGeometry()))
      group.add(node)
    }
  }
  const stray = new Mesh(new BoxGeometry())
  stray.name = 'helper'
  root.add(stray)
  return root
}

function meshOf(root: Object3D, key: string) {
  let found: Mesh | undefined
  root.traverse((o) => {
    if (o instanceof Mesh && o.parent?.name === key) found = o
  })
  return found!
}
const mat = (root: Object3D, key: string) => meshOf(root, key).material as MeshStandardMaterial
const hit = (object: Object3D) => ({ object }) as Intersection

describe('anatomy', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('exposes all 7 anatomical systems and 147 catalog structures', () => {
    expect(SYSTEMS).toEqual(['skin', 'muscles', 'skeleton', 'joints', 'organs', 'vessels', 'nerves'])
    expect(ANATOMY_STRUCTURES).toHaveLength(147)
    for (const keys of Object.values(ZONE_STRUCTURES)) for (const k of keys) expect(ANATOMY_BY_KEY[k]).toBeDefined()
    expect(searchCatalog('genou', 'male').some((s) => s.key === 'knee_l')).toBe(true)
    expect(searchCatalog('', 'male').some((s) => s.key === 'uterus')).toBe(false)
    expect(searchCatalog('', 'female').some((s) => s.key === 'uterus')).toBe(true)
    expect(structureDetails('knee_r')).toMatchObject({ key: 'knee_r', system: 'joints', systemLabel: 'Articulations' })
    expect(structureDetails('unknown')).toBeNull()
  })

  it('turns zone & structure statuses into highlights, worst status winning', () => {
    const h = highlightsFor(
      { coeur: 'critical', poumons: 'warning', tete: 'normal', bras_g: 'unavailable', corps: 'warning' },
      { knee_r: 'warning' },
      null,
      'heart',
      ['heat_exhaustion'],
    )
    expect(Object.fromEntries(h.keys)).toEqual({
      heart: 'critical',
      lung_l: 'warning',
      lung_r: 'warning',
      knee_r: 'warning',
    })
    expect(h.wholeBody).toBe('warning')
    expect(h.selectedKey).toBe('heart')
    expect(highlightsFor({ corps: 'critical' }).wholeBody).toBe('critical')
    expect(highlightsFor({}).wholeBody).toBeNull()
  })

  it('gives each structure its key, system, 12 joint anchors and material; skin is not pickable', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    expect([...model.groups.keys()].sort()).toEqual(['joints', 'muscles', 'nerves', 'organs', 'skeleton', 'skin', 'vessels'])
    expect(model.parts.get('heart')?.system).toBe('organs')
    expect(model.parts.get('knee_r')?.system).toBe('joints')
    expect(meshOf(root, 'heart').userData).toMatchObject({ anatomyKey: 'heart', system: 'organs' })
    expect(mat(root, 'heart').color.getHexString()).toBe('b8352c')
    expect(mat(root, 'forearm_l').transparent).toBe(true)
    expect(meshOf(root, 'skin').material).toBe(model.skin)
    expect(meshOf(root, 'skin').renderOrder).toBe(10)
    expect((root.getObjectByName('helper') as Mesh).userData.anatomyKey).toBeUndefined()
  })

  it('hides switched-off layers but keeps alerted and selected structures visible', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    const off = { ...DEFAULT_LAYERS, skin: false, organs: false, muscles: false, joints: false }
    applyLayers(model, off, highlightsFor({ coeur: 'critical' }, { shin_muscles_l: 'critical' }, null, 'knee_r'))
    expect(model.groups.get('organs')?.visible).toBe(true)
    expect(model.groups.get('muscles')?.visible).toBe(true)
    expect(model.groups.get('joints')?.visible).toBe(true)
    expect(meshOf(root, 'heart').visible).toBe(true)
    expect(meshOf(root, 'shin_muscles_l').visible).toBe(true)
    expect(meshOf(root, 'brain').visible).toBe(false)
    expect(model.groups.get('skin')?.visible).toBe(false)

    applyLayers(model, off, highlightsFor({ corps: 'warning' }))
    expect(model.groups.get('skin')?.visible).toBe(true)
    expect(model.groups.get('organs')?.visible).toBe(false)
  })

  it('pulses critical/warning/selected highlights and applies systemic Fresnel skin colors', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    applyFrame(
      model,
      highlightsFor({ coeur: 'critical', jambe_g: 'warning', corps: 'critical' }, {}, 'critical', 'forearm_l', ['heatstroke']),
      0,
    )
    expect(mat(root, 'heart').emissive.getHexString()).toBe('ef4444')
    expect(mat(root, 'heart').emissiveIntensity).toBeCloseTo(0.42)
    expect(mat(root, 'shin_muscles_l').emissive.getHexString()).toBe('f59e0b')
    expect(mat(root, 'forearm_l').emissive.getHexString()).toBe('38bdf8')
    expect(mat(root, 'forearm_l').emissiveIntensity).toBeCloseTo(0.72)
    expect(mat(root, 'brain').emissiveIntensity).toBe(0)
    expect(model.skin.uniforms.uAlertMix.value).toBeCloseTo(0.79)
    expect(model.skin.uniforms.uAlertColor.value.getHexString()).toBe('ef4444')

    applyFrame(model, highlightsFor({ corps: 'warning' }, {}, 'warning', null, ['dehydration']), 0, 'brain')
    expect(model.skin.uniforms.uAlertMix.value).toBeCloseTo(0.59)
    expect(mat(root, 'brain').emissive.getHexString()).toBe('ff7a2f')

    applyFrame(model, highlightsFor({}), 1)
    expect(model.skin.uniforms.uAlertMix.value).toBe(0)
    expect(mat(root, 'shin_muscles_l').opacity).toBe(0.85)
    expect(mat(root, 'shin_muscles_l').transparent).toBe(true)
  })

  it('projects 3D callout pins for alerted and selected structures', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    const cam = new PerspectiveCamera(35, 1, 0.1, 20)
    cam.position.set(0, 0.9, 4)
    cam.lookAt(0, 0.9, 0)
    cam.updateMatrixWorld()
    const pins = projectCallouts(
      model,
      cam,
      400,
      800,
      highlightsFor({ coeur: 'critical' }, {}, null, 'knee_r'),
    )
    expect(pins.map((p) => [p.key, p.tone])).toEqual([
      ['heart', 'critical'],
      ['knee_r', 'selected'],
    ])
    expect(projectCallouts(model, cam, 0, 0, highlightsFor({ coeur: 'critical' }))).toEqual([])
  })

  it('picks the visible structure under the pointer, joints and organs first', () => {
    const root = fakeGltf()
    prepareModel(root)
    const [skin, bone, heart, brain] = ['skin', 'forearm_l', 'heart', 'brain'].map((k) => meshOf(root, k))
    expect(pick([hit(skin), hit(bone), hit(heart)])).toBe('heart')
    expect(pick([hit(skin), hit(bone)])).toBe('forearm_l')
    brain.visible = false
    expect(pick([hit(brain)])).toBeNull()
    expect(pick([hit(root.getObjectByName('helper')!)])).toBeNull()
    expect(pick([])).toBeNull()
  })

  it('names every structure of the catalog in French, with its side', () => {
    for (const s of ANATOMY_STRUCTURES) expect(frenchLabel(s.label), s.label).toBeTruthy()
    expect(structureLabel('heart')).toBe('Cœur')
    expect(structureLabel('lung_l')).toBe('Poumon (G)')
    expect(structureLabel('arteries_arm_l')).toBe('Artères — bras gauche')
    expect(structureLabel('unknown')).toBe('unknown')
    expect(frenchLabel('Veins — Tail')).toBeNull()
    expect(frenchLabel('Wing (L)')).toBeNull()
  })

  it('detects WebGL', () => {
    expect(hasWebGL()).toBe(false)
    vi.stubGlobal('WebGLRenderingContext', class {})
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    spy.mockReturnValue({} as RenderingContext)
    expect(hasWebGL()).toBe(true)
    spy.mockReturnValue(null)
    expect(hasWebGL()).toBe(false)
    spy.mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(hasWebGL()).toBe(false)
    spy.mockRestore()
  })
})
