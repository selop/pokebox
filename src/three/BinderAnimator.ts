import { DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three'
import type { Scene } from 'three'
import type { useAppStore } from '@/stores/app'
import type { useCardLoader } from '@/composables/useCardLoader'
import type { CardSceneBuilder } from '@/three/CardSceneBuilder'
import type { TiltState } from '@/three/FanAnimator'
import { CARD_ASPECT } from '@/three/buildCard'
import {
  BINDER_STYLE,
  fillPage,
  retexturePage,
  type BinderParts,
} from '@/three/BinderLayoutBuilder'
import { paint } from '@/three/buildBox'
import { CARD_CATALOG } from '@/data/cardCatalog'
import { pageIds, pageOf, stepView, viewIds, viewStart } from '@/data/binderPages'
import { prefersReducedMotion } from '@/utils/reducedMotion'

type CardLoaderInstance = ReturnType<typeof useCardLoader>

const TURN_DURATION = 0.5
const LIFT_DURATION = 0.6
const RETURN_DURATION = 0.45
/** How far in front of the screen plane the inspected card is held (cm). */
const INSPECT_Z = 1
/** A highlighted pocket card comes forward out of its sleeve (cm) and slides up out of the pocket's mouth (share of its height). */
const HIGHLIGHT_LIFT = 0.8
const HIGHLIGHT_SLIDE = 0.07

interface Turn {
  dir: 1 | -1
  from: number
  to: number
  startTime: number
}

interface Inspected {
  id: string
  mesh: Mesh
  phase: 'lifting' | 'held' | 'returning'
  startTime: number
  fromPos: Vector3
  fromQuat: Quaternion
  fromScale: number
  /** Where a returning card goes back to. */
  toPos?: Vector3
  toQuat?: Quaternion
  toScale?: number
}

const WHITE = paint(0xffffff)
const CANDLELIGHT = paint(BINDER_STYLE.cardGlow.dimmedTint)

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/**
 * The binder's motion: turning a page (a leaf swings about the spine and its
 * content swaps at the halfway point), lifting a pocket card out to the
 * centre front with its holo shader and putting it back, and the highlight
 * the arrow keys and the mouse move over the pockets.
 *
 * Pockets are re-textured in place; nothing is rebuilt per page.
 */
export class BinderAnimator {
  private turnState: Turn | null = null
  private active: Inspected | null = null
  private returning: Inspected[] = []
  private _highlightId: string | null = null

  constructor(
    private readonly store: ReturnType<typeof useAppStore>,
    private readonly getScene: () => Scene | null,
    private readonly getLoader: () => CardLoaderInstance | null,
    private readonly cardSceneBuilder: CardSceneBuilder,
    /** Tells the scene which card meshes exist (the inspected and returning cards), for its shader updates. */
    private readonly setMeshes: (meshes: Mesh[]) => void,
  ) {}

  private get parts(): BinderParts | null {
    return (this.getScene()?.userData.binder as BinderParts | undefined) ?? null
  }

  private get ids(): string[] {
    return CARD_CATALOG.value.map((c) => c.id)
  }

  get isTurning(): boolean {
    return this.turnState !== null
  }

  /** The card held out of the binder (or lifting out), if any. */
  get inspectedId(): string | null {
    return this.active?.id ?? null
  }

  /** The held card's mesh, for the depth-of-field focus. */
  get inspectedMesh(): Mesh | null {
    return this.active?.mesh ?? null
  }

  /** True while a card flies back into its pocket. */
  get isReturning(): boolean {
    return this.returning.length > 0
  }

  get highlightId(): string | null {
    return this._highlightId
  }

  /** The first page of the view showing now. */
  private get start(): number {
    return viewStart(this.store.binderPage, this.ids.length, this.store.isMobile)
  }

  private thumb = (id: string) => this.getLoader()?.getThumb(id) ?? null

  /** Forget a running turn and drop the held cards (the scene is being rebuilt). */
  reset(): void {
    this.turnState = null
    const parts = this.parts
    if (parts) {
      parts.leaf.group.visible = false
      parts.highlight.removeFromParent()
    }
    // Keep the held card's full textures (it is taken out again after the rebuild);
    // the ones on their way back are done with
    if (this.active) this.disposeCard(this.active, false)
    for (const c of this.returning) this.disposeCard(c, c.id !== this.active?.id)
    this.active = null
    this.returning = []
    this._highlightId = null
    this.setMeshes([])
    this.store.inspectedCardId = null
  }

  /**
   * Fill the pages with the current view's cards (thumbnails that arrived
   * since show up too). Mid turn the pages and the leaf keep their cards and
   * only pick up thumbnails that arrived; the turn's end fills the view.
   */
  refresh(): void {
    const parts = this.parts
    if (!parts) return
    if (this.turnState) {
      for (const page of [...parts.pages, parts.leaf, parts.leaf.back]) retexturePage(page, this.thumb)
      return
    }
    const ids = this.ids
    const start = this.start
    parts.pages.forEach((page, i) => fillPage(page, pageIds(ids, start + i), this.thumb))
    this.syncPockets()
  }

  /** Pockets of cards held out of the binder stay empty. */
  private syncPockets(): void {
    const parts = this.parts
    if (!parts) return
    const out = new Set([this.active?.id, ...this.returning.map((c) => c.id)])
    for (const page of parts.pages) {
      for (const pocket of page.pockets) {
        const id = pocket.userData.cardId as string | null
        pocket.visible = id !== null && !out.has(id)
      }
    }
  }

  private findPocket(id: string): Mesh | null {
    for (const page of this.parts?.pages ?? []) {
      for (const pocket of page.pockets) if (pocket.userData.cardId === id) return pocket
    }
    return null
  }

  // ── Page turning ──

  /** Turn a spread (a page on a phone) back (-1) or on (1). False at either end or while busy. */
  turn(dir: number): boolean {
    if (this.turnState) return false
    const from = this.start
    const to = stepView(from, dir, this.ids.length, this.store.isMobile)
    if (to === from) return false
    this._highlightId = null
    this.store.binderPage = to
    const parts = this.parts
    if (!parts || prefersReducedMotion.value) {
      this.refresh()
      return true
    }
    this.turnState = {
      dir: dir > 0 ? 1 : -1,
      from,
      to,
      startTime: performance.now() * 0.001,
    }
    this.beginTurn(parts, this.turnState)
    return true
  }

  /** What each page and the leaf show at the start of a turn. */
  private beginTurn(parts: BinderParts, t: Turn): void {
    const ids = this.ids
    const { leaf, pages } = parts
    leaf.group.visible = true
    // The leaf is a real page: cards on its front (facing the viewer on the
    // right) and on its back (facing the viewer once it lies on the left)
    if (pages.length === 1) {
      // A phone page: the old page swings out toward the viewer, or the new one swings in
      if (t.dir > 0) {
        fillPage(leaf, pageIds(ids, t.from), this.thumb)
        fillPage(pages[0]!, pageIds(ids, t.to), this.thumb)
      } else {
        fillPage(leaf, pageIds(ids, t.to), this.thumb)
      }
      fillPage(leaf.back, [], this.thumb, true)
    } else if (t.dir > 0) {
      // The right page lifts off, uncovering the next spread's right page; its back is the next left page
      fillPage(leaf, pageIds(ids, t.from + 1), this.thumb)
      fillPage(leaf.back, pageIds(ids, t.to), this.thumb, true)
      fillPage(pages[1]!, pageIds(ids, t.to + 1), this.thumb)
    } else {
      // The left page lifts off (seen from its back), uncovering the previous left page
      fillPage(leaf.back, pageIds(ids, t.from), this.thumb, true)
      fillPage(leaf, pageIds(ids, t.to + 1), this.thumb)
      fillPage(pages[0]!, pageIds(ids, t.to), this.thumb)
    }
    this.syncPockets()
    this.poseLeaf(parts, t, 0)
  }

  /** Swing the leaf to progress `e` (0–1, eased) of the turn. */
  private poseLeaf(parts: BinderParts, t: Turn, e: number): void {
    const leaf = parts.leaf.group
    if (parts.pages.length === 1) {
      // Negative angles swing the free edge toward the viewer
      const a = t.dir > 0 ? -e : -(1 - e)
      leaf.rotation.y = (a * Math.PI) / 2
      return
    }
    const [left, right] = parts.pageRotations as [number, number]
    // Right rest → over the spine toward the viewer → left rest (seen from the back)
    const rightA = right
    const leftA = left - Math.PI
    leaf.rotation.y = t.dir > 0 ? rightA + (leftA - rightA) * e : leftA + (rightA - leftA) * e
  }

  private tickTurn(time: number): void {
    const t = this.turnState
    const parts = this.parts
    if (!t || !parts) return
    const raw = Math.min((time - t.startTime) / TURN_DURATION, 1)
    const e = easeInOutCubic(raw)
    this.poseLeaf(parts, t, e)

    if (raw >= 1) {
      parts.leaf.group.visible = false
      this.turnState = null
      this.refresh()
    }
  }

  // ── Inspecting ──

  /**
   * Lift card `id` out of its pocket to the centre front, with its holo
   * shader. `instant` puts it there at once (after a rebuild).
   */
  inspect(id: string, instant = false): void {
    const scene = this.getScene()
    const loader = this.getLoader()
    if (!scene || !loader || this.active?.id === id) return
    if (this.active) this.putBack(this.active)

    const store = this.store
    const dims = store.dimensions
    const cardH = dims.screenH * store.singleCardSize
    const mesh = new Mesh(
      new PlaneGeometry(cardH * CARD_ASPECT, cardH),
      new MeshBasicMaterial({ map: this.thumb(id), transparent: true, side: DoubleSide }),
    )
    mesh.userData.cardId = id
    mesh.renderOrder = 200
    mesh.castShadow = true

    // Start in the pocket when the card is showing, else rise from below the binder
    const pocket = this.findPocket(id)
    const fromPos = new Vector3()
    const fromQuat = new Quaternion()
    let fromScale = 0.3
    if (pocket && this.parts) {
      pocket.getWorldPosition(fromPos)
      pocket.getWorldQuaternion(fromQuat)
      fromScale = this.parts.layout.cardH / cardH
    } else {
      fromPos.set(0, -dims.screenH * 0.4, this.parts?.layout.center.z ?? 0)
    }
    mesh.position.copy(fromPos)
    mesh.quaternion.copy(fromQuat)
    mesh.scale.setScalar(fromScale)
    scene.add(mesh)

    this.active = {
      id,
      mesh,
      phase: instant || prefersReducedMotion.value ? 'held' : 'lifting',
      startTime: performance.now() * 0.001,
      fromPos,
      fromQuat,
      fromScale,
    }
    this._highlightId = id
    store.inspectedCardId = id
    store.currentCardId = id
    this.syncPockets()
    this.publishMeshes()

    // The full front, mask and etch foil, then the card's own holo shader
    void loader.loadCards([id]).then(() => {
      if (this.active?.mesh !== mesh && !this.returning.some((c) => c.mesh === mesh)) {
        // Put back or stepped past before the load finished: free what just arrived
        if (this.active?.id !== id) loader.release(id)
        return
      }
      this.cardSceneBuilder.upgradeFanCardShader(mesh)
    })
  }

  /** Put the inspected card back in its pocket; the page stays where it is. */
  close(): void {
    if (!this.active) return
    this.putBack(this.active)
    this.active = null
    this.store.inspectedCardId = null
  }

  /** Previous (-1) or next (1) card in catalog order while inspecting, turning the page underneath if needed. */
  stepInspect(dir: number): void {
    if (!this.active || this.turnState) return
    const ids = this.ids
    const i = ids.indexOf(this.active.id)
    const next = ids[i + Math.sign(dir)]
    if (i < 0 || !next) return
    const nextStart = viewStart(pageOf(ids, next), ids.length, this.store.isMobile)
    if (nextStart !== this.start) this.turn(nextStart > this.start ? 1 : -1)
    this.inspect(next)
  }

  private putBack(card: Inspected): void {
    const pocket = viewIds(this.ids, this.start, this.store.isMobile).includes(card.id)
      ? this.findPocket(card.id)
      : null
    // Its page has turned away (or is turning): it just goes
    if (!pocket || this.turnState || prefersReducedMotion.value) {
      this.disposeCard(card)
      if (this.active === card) this.active = null
      this.syncPockets()
      this.publishMeshes()
      return
    }
    const toPos = new Vector3()
    const toQuat = new Quaternion()
    pocket.getWorldPosition(toPos)
    pocket.getWorldQuaternion(toQuat)
    const cardH = this.store.dimensions.screenH * this.store.singleCardSize
    Object.assign(card, {
      phase: 'returning',
      startTime: performance.now() * 0.001,
      fromPos: card.mesh.position.clone(),
      fromQuat: card.mesh.quaternion.clone(),
      fromScale: card.mesh.scale.x,
      toPos,
      toQuat,
      toScale: (this.parts?.layout.cardH ?? cardH) / cardH,
    })
    this.returning.push(card)
  }

  private disposeCard(card: Inspected, release = true): void {
    this.getScene()?.remove(card.mesh)
    card.mesh.geometry.dispose()
    const mats = Array.isArray(card.mesh.material) ? card.mesh.material : [card.mesh.material]
    for (const m of mats) m.dispose()
    // Full-size textures are only kept while a card is out of the binder
    // (unless the same card was taken out again meanwhile)
    if (release && (card === this.active || this.active?.id !== card.id)) {
      this.getLoader()?.release(card.id)
    }
  }

  private publishMeshes(): void {
    this.setMeshes([...(this.active ? [this.active.mesh] : []), ...this.returning.map((c) => c.mesh)])
  }

  // ── Highlight ──

  /** Move the highlight through the visible cards in reading order; starts at the first. */
  moveHighlight(dir: number): void {
    if (this.active) return
    const visible = viewIds(this.ids, this.start, this.store.isMobile)
    if (visible.length === 0) return
    const i = this._highlightId ? visible.indexOf(this._highlightId) : -1
    const next = i < 0 ? 0 : Math.min(Math.max(i + Math.sign(dir), 0), visible.length - 1)
    this._highlightId = visible[next]!
  }

  setHighlight(id: string | null): void {
    this._highlightId = id
  }

  // ── Per frame ──

  /**
   * The highlighted pocket card comes forward out of its sleeve and slides
   * up out of the pocket's mouth, with a yellow glow round it; the others
   * settle back.
   */
  private tickHighlight(parts: BinderParts, dt: number): void {
    const k = 1 - Math.pow(0.001, dt)
    const slide = parts.layout.cardH * HIGHLIGHT_SLIDE
    let lit: Mesh | null = null
    for (const page of parts.pages) {
      for (const pocket of page.pockets) {
        const on =
          !this.active && !this.turnState && pocket.visible && pocket.userData.cardId === this._highlightId
        if (on) lit = pocket
        const lift = (pocket.userData.lift ?? 0) as number
        const next = lift + ((on ? 1 : 0) - lift) * k
        pocket.userData.lift = next
        // Resting place from fillPage, the lift on top
        pocket.position.y = (pocket.userData.restY as number) + next * slide
        pocket.position.z = BINDER_STYLE.cardZ + next * HIGHLIGHT_LIFT
      }
    }
    const glow = parts.highlight
    if (lit && glow.parent !== lit) lit.add(glow)
    const target = lit ? 1 : 0
    glow.material.opacity += (target - glow.material.opacity) * k
    glow.visible = glow.parent !== null && glow.material.opacity > 0.01
  }

  /**
   * The pocket cards stay readable when the lights are dimmed, warmed as if
   * by the candles, and the sleeves' and rings' reflections fade with the lamps.
   */
  private tickLights(parts: BinderParts, dt: number): void {
    const dim = this.store.isDimmed
    const k = 1 - Math.pow(0.15, dt)
    const g = BINDER_STYLE.cardGlow
    const tint = dim ? CANDLELIGHT : WHITE
    for (const m of parts.cards) {
      m.emissiveIntensity += ((dim ? g.dimmed : g.lit) - m.emissiveIntensity) * k
      m.emissive.lerp(tint, k)
    }
    const c = BINDER_STYLE.coverGlow
    parts.cover.emissiveIntensity += ((dim ? c.dimmed : c.lit) - parts.cover.emissiveIntensity) * k
    const share = dim ? BINDER_STYLE.shine.dimmed : 1
    for (const [m, lit] of parts.shiny) m.envMapIntensity += (lit * share - m.envMapIntensity) * k
  }

  tick(time: number, dt: number, tilt: TiltState): void {
    this.tickTurn(time)

    const parts = this.parts
    if (parts) {
      this.tickHighlight(parts, dt)
      this.tickLights(parts, dt)
    }

    const store = this.store
    const dims = store.dimensions
    const target = new Vector3(
      (store.cardTransform.x / 100) * dims.screenW,
      (store.cardTransform.y / 100) * dims.screenH,
      INSPECT_Z,
    )
    const a = this.active
    if (a) {
      const held = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt.rotateX)
      held.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), tilt.rotateY))
      if (a.phase === 'lifting') {
        const raw = Math.min((time - a.startTime) / LIFT_DURATION, 1)
        const e = easeInOutCubic(raw)
        a.mesh.position.lerpVectors(a.fromPos, target, e)
        // Arc toward the viewer on the way out of the sleeve
        a.mesh.position.z += Math.sin(e * Math.PI) * 3
        a.mesh.quaternion.slerpQuaternions(a.fromQuat, held, e)
        a.mesh.scale.setScalar(a.fromScale + (1 - a.fromScale) * e)
        if (raw >= 1) a.phase = 'held'
      } else {
        a.mesh.position.copy(target)
        a.mesh.quaternion.copy(held)
        a.mesh.scale.setScalar(1)
      }
    }

    let returned = false
    for (const r of this.returning) {
      const raw = Math.min((time - r.startTime) / RETURN_DURATION, 1)
      const e = easeInOutCubic(raw)
      r.mesh.position.lerpVectors(r.fromPos, r.toPos!, e)
      r.mesh.quaternion.slerpQuaternions(r.fromQuat, r.toQuat!, e)
      r.mesh.scale.setScalar(r.fromScale + (r.toScale! - r.fromScale) * e)
      if (raw >= 1) {
        this.disposeCard(r)
        r.phase = 'held' // marks it done
        returned = true
      }
    }
    if (returned) {
      this.returning = this.returning.filter((r) => r.phase === 'returning')
      this.syncPockets()
      this.publishMeshes()
    }
  }
}
