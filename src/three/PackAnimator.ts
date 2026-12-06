import { Vector3 } from 'three'
import type { PackMesh, PackParts } from '@/three/buildPacks'
import { PACK_STYLE } from '@/three/buildPacks'

/**
 * The set picker's motion. Hovered or focused packs lift a little. One at a
 * time (phone) the packs all stand in the middle of the riser and only the
 * shown one is up: browsing lowers it into the riser, as into a slot, and
 * raises the next, so nothing ever passes through the box's walls. A chosen
 * pack comes to the middle, shakes, and its top strip tears off at the crimp;
 * the others sink back into the riser. Then `onOpened` tells the store, whose
 * state machine deals the cards out of the pack's mouth (see `mouth()`), or
 * holds the open pack, wobbling gently, while the set is still loading. Once
 * the cards are out, the spent pack drops away and `onSpent` frees it.
 *
 * Under reduced motion the chosen pack only lifts (no shake, tear or drop),
 * the others go at once instead of sinking, and hovered packs don't rise.
 */

/** Seconds per phase of opening. */
export const OPEN_TIMES = { lift: 0.45, shake: 0.35, tear: 0.45, drop: 0.7 }
/** Reduced motion: the pack lifts, quickly, and that is all. */
export const OPEN_TIMES_REDUCED = { lift: 0.25, shake: 0, tear: 0, drop: 0 }

/** How far a hovered or focused pack rises, per pack height, and comes forward (cm). */
const HOVER = { rise: 0.05, forward: 0.8 }

type Phase = 'lift' | 'shake' | 'tear' | 'open' | 'drop'

interface Opening {
  pack: PackMesh
  phase: Phase
  start: number
  /** The pack's place and turn when it was chosen. */
  from: Vector3
  fromTurn: number
  fromTilt: number
  fromRoll: number
  reduced: boolean
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

export class PackAnimator {
  private parts: PackParts | null = null
  private opening: Opening | null = null
  /** Each pack's hover lift, eased (0–1). */
  private lift = new Map<PackMesh, number>()
  /** Where the others have sunk to (0–1). */
  private sink = 0
  /** One at a time: the pack that is up or on its way, and how far each is down in the riser (0–1). */
  private shown = -1
  private down = new Map<PackMesh, number>()

  constructor(
    private onOpened: () => void,
    private onSpent: (parts: PackParts) => void,
  ) {}

  /** Take over a newly built picker. */
  attach(parts: PackParts): void {
    this.parts = parts
    this.opening = null
    this.lift.clear()
    this.sink = 0
    this.shown = -1
    this.down.clear()
  }

  /** Let go of the picker without animating it (it was disposed). */
  detach(): void {
    this.parts = null
    this.opening = null
    this.lift.clear()
  }

  get isOpening(): boolean {
    return this.opening !== null
  }

  /** Start opening the set's pack. Ignored while one is already opening. */
  choose(setId: string, time: number, reduced: boolean): boolean {
    const pack = this.parts?.packs.find((p) => p.setId === setId)
    if (!pack || this.opening) return false
    const g = pack.group
    // The name tags go with the choice, as the others sink away
    for (const tag of this.parts!.tags) tag.visible = false
    this.opening = {
      pack,
      phase: 'lift',
      start: time,
      from: g.position.clone(),
      fromTurn: g.rotation.y,
      fromTilt: g.rotation.x,
      fromRoll: g.rotation.z,
      reduced,
    }
    return true
  }

  /**
   * The middle of the opened pack's mouth, in world space: where the cards
   * come out. Null when no pack is open.
   */
  mouth(): Vector3 | null {
    const o = this.opening
    if (!o || !this.parts) return null
    o.pack.group.updateWorldMatrix(true, false)
    return o.pack.group.localToWorld(new Vector3(0, (0.5 - PACK_STYLE.tear.at) * this.parts.h, 0.2))
  }

  /**
   * The cards are being dealt: the rest of the picker goes, and the opened
   * pack drops away. Returns the picker's parts, which the caller keeps in the
   * scene until `onSpent` hands them back to be freed; null when nothing was
   * opened (free them now).
   */
  spend(time: number): PackParts | null {
    const parts = this.parts
    const o = this.opening
    if (!parts || !o) return null
    for (const child of parts.root.children) child.visible = child === parts.row
    for (const pack of parts.packs) pack.group.visible = pack === o.pack
    for (const tag of parts.tags) tag.visible = false
    o.phase = 'drop'
    o.start = time
    return parts
  }

  tick(
    time: number,
    dt: number,
    hovered: ReadonlySet<string>,
    centreIndex: number,
    reduced = false,
  ): void {
    const parts = this.parts
    if (!parts) return
    const o = this.opening

    if (parts.single) {
      this.tickSingle(parts, centreIndex, dt, reduced)
      if (o) this.tickOpening(parts, o, time)
      return
    }

    const k = 1 - Math.pow(0.0005, dt)
    this.sink = reduced
      ? o
        ? 1
        : 0
      : this.sink + ((o ? 1 : 0) - this.sink) * (1 - Math.pow(0.02, dt))
    for (const pack of parts.packs) {
      if (o && pack === o.pack) continue
      const up =
        (this.lift.get(pack) ?? 0) +
        ((!o && !reduced && hovered.has(pack.setId) ? 1 : 0) - (this.lift.get(pack) ?? 0)) * k
      this.lift.set(pack, up)
      const g = pack.group
      g.position.set(
        pack.rest.x,
        pack.rest.y + up * HOVER.rise * parts.h - this.sink * parts.h * 1.6,
        pack.rest.z + up * HOVER.forward,
      )
      g.rotation.set(pack.restTilt * (1 - up * 0.6), pack.restTurn * (1 - up * 0.4), pack.restRoll)
      // Sunk into the riser, out of sight
      g.visible = this.sink < 0.9
    }
    if (o) this.tickOpening(parts, o, time)
  }

  private tickOpening(parts: PackParts, o: Opening, time: number): void {
    const times = o.reduced ? OPEN_TIMES_REDUCED : OPEN_TIMES
    const g = o.pack.group
    const elapsed = time - o.start
    // The middle of the band, in the row's space (the row slides on a phone)
    const target = parts.centre.clone()
    target.x -= parts.row.position.x

    if (o.phase === 'lift') {
      const e = ease(clamp01(elapsed / times.lift))
      g.position.lerpVectors(o.from, target, e)
      g.position.z += Math.sin(e * Math.PI) * 1.5
      g.rotation.set(o.fromTilt * (1 - e), o.fromTurn * (1 - e), o.fromRoll * (1 - e))
      g.scale.setScalar(1 + (parts.chosenScale - 1) * e)
      if (elapsed >= times.lift) this.next(o, time, o.reduced ? 'open' : 'shake')
      return
    }
    g.position.copy(target)
    g.scale.setScalar(parts.chosenScale)

    if (o.phase === 'shake') {
      const t = clamp01(elapsed / times.shake)
      // A few quick twists that die away, as when a pack is shaken before it is opened
      g.rotation.set(0, 0, Math.sin(t * Math.PI * 7) * 0.07 * (1 - t))
      g.position.y += Math.sin(t * Math.PI * 9) * 0.15 * (1 - t)
      if (elapsed >= times.shake) this.next(o, time, 'tear')
      return
    }

    if (o.phase === 'tear') {
      const t = clamp01(elapsed / times.tear)
      const s = o.pack.strip
      // Peel from the right end, then fly off up and to the right, shrinking out of sight
      const peel = ease(clamp01(t / 0.45))
      const fly = ease(clamp01((t - 0.35) / 0.65))
      s.rotation.z = peel * 0.35 + fly * 1.1
      s.position.x = -parts.w / 2 + fly * parts.w * 0.9
      s.position.y = (0.5 - PACK_STYLE.tear.at) * parts.h + fly * parts.h * 0.35
      s.position.z = fly * 2
      s.scale.setScalar(Math.max(0.001, 1 - fly))
      g.rotation.set(0, 0, -peel * 0.03 * (1 - fly))
      if (elapsed >= times.tear) {
        s.visible = false
        this.next(o, time, 'open')
      }
      return
    }

    if (o.phase === 'open') {
      // Waiting for the set to load: a gentle sway, unless motion is reduced
      g.rotation.set(
        0,
        o.reduced ? 0 : Math.sin(elapsed * 2.2) * 0.05,
        o.reduced ? 0 : Math.sin(elapsed * 1.7) * 0.02,
      )
      return
    }

    // 'drop': the spent pack falls back and away while the cards fan out
    const t = clamp01(times.drop > 0 ? elapsed / times.drop : 1)
    const e = t * t
    g.position.y -= e * parts.h * 1.6
    g.position.z -= e * 4
    // One at a time the pack fills the box's width: it falls straight back, not rolling into a wall
    g.rotation.set(-e * 0.6, 0, parts.single ? 0 : e * 0.4)
    if (t >= 1) {
      this.parts = null
      this.opening = null
      this.onSpent(parts)
    }
  }

  /**
   * One at a time: the shown pack goes down into the riser before the next
   * comes up, at the same place, so two never pass through each other.
   */
  private tickSingle(parts: PackParts, centreIndex: number, dt: number, reduced: boolean) {
    const o = this.opening
    const speed = dt / 0.22
    const packs = parts.packs
    if (this.shown < 0) {
      // On opening, the current pack is already up
      this.shown = centreIndex
      for (const [i, pack] of packs.entries()) this.down.set(pack, i === centreIndex ? 0 : 1)
    }
    const shown = packs[this.shown]
    const isDown = (p: PackMesh | undefined) => !p || (this.down.get(p) ?? 1) >= 1
    // Only once the shown pack is down does the wanted one come up
    if (!o && centreIndex !== this.shown && (reduced || isDown(shown))) this.shown = centreIndex
    for (const [i, pack] of packs.entries()) {
      if (o && pack === o.pack) continue
      const want =
        !o &&
        i === this.shown &&
        i === centreIndex &&
        (reduced || packs.every((p) => p === pack || isDown(p)))
      const was = this.down.get(pack) ?? 1
      const now = reduced ? (want ? 0 : 1) : Math.min(1, Math.max(0, was + (want ? -speed : speed)))
      this.down.set(pack, now)
      // Eased, and far enough that its top is below the riser's
      const e = now * now * (3 - 2 * now)
      const g = pack.group
      g.position.set(pack.rest.x, pack.rest.y - e * parts.h * 1.15, pack.rest.z)
      g.rotation.set(pack.restTilt, pack.restTurn, pack.restRoll)
      g.visible = now < 1
      if (pack.tag) pack.tag.visible = !o && i === this.shown && now < 0.5
    }
  }

  private next(o: Opening, time: number, phase: Phase): void {
    o.phase = phase
    o.start = time
    if (phase === 'open') this.onOpened()
  }
}
