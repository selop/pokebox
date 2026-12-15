import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  AmbientLight,
  Color,
  DirectionalLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  NoToneMapping,
  PerspectiveCamera,
  PointLight,
  Points,
  Raycaster,
  Scene,
  SpotLight,
  TextureLoader,
  VSMShadowMap,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { ToneMappingAlgorithm } from '@/types'
import type { Texture, ToneMapping } from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { useAppStore } from '@/stores/app'
import {
  applyRoom,
  buildBoxShell,
  loadInteriorTextures,
  type InteriorTextures,
} from '@/three/buildBox'
import { roomFor } from '@/data/rooms'
import { populateFurniture } from '@/three/buildFurniture'
import { buildProps, dressProps, packTexture, type PropParts } from '@/three/buildProps'
import { buildDepthShade, buildDust, tickDust } from '@/three/buildAir'
import { buildPackRow, disposePacks, packScreenRect, tickPackLights, type PackParts } from '@/three/buildPacks'
import { PackAnimator } from '@/three/PackAnimator'
import { SHADOWBOX_STYLE, setShadowboxOpen, shadowboxSubject } from '@/three/buildShadowbox'
import {
  buildControls,
  disposeControls,
  fitPlinth,
  placeTiles,
  screenRect,
  showControls,
} from '@/three/buildControls'
import type { ControlState, SceneControls } from '@/three/buildControls'
import { CARD_ASPECT, buildActivationMaterial } from '@/three/buildCard'
import { mulberry32 } from '@/three/utils'
import { CardNavigator } from '@/three/CardNavigator'
import { MergeAnimator } from '@/three/MergeAnimator'
import { CardSceneBuilder } from '@/three/CardSceneBuilder'
import { FanAnimator } from '@/three/FanAnimator'
import { StackAnimator } from '@/three/StackAnimator'
import { BinderAnimator } from '@/three/BinderAnimator'
import {
  disposeBinder,
  pocketMeshes,
  restyleBinder,
  type BinderParts,
} from '@/three/BinderLayoutBuilder'
import { CARD_CATALOG, SET_REGISTRY } from '@/data/cardCatalog'
import { pageOf, preloadIds, viewIds, viewStart } from '@/data/binderPages'
import { updateShaderUniforms } from '@/three/ShaderUniformUpdater'
import { useCardLoader } from './useCardLoader'
import { useUniformWatchers } from './useUniformWatchers'
import { useSceneTimers } from './useSceneTimers'
import { useMouseTilt } from './useMouseTilt'
import { usePointerParallax } from './usePointerParallax'
import { useSwipeGesture } from './useSwipeGesture'
import { useGyroscope } from './useGyroscope'
import { perfTracker } from '@/utils/perfTracker'
import { prefersReducedMotion } from '@/utils/reducedMotion'

export function useThreeScene(containerRef: Ref<HTMLElement | null>) {
  const store = useAppStore()

  let renderer: WebGLRenderer | null = null
  let scene: Scene | null = null
  let camera: PerspectiveCamera | null = null
  let animationId: number | null = null
  let lastTime = performance.now() * 0.001
  let dimStartTime = 0
  let wasDimmed = false

  // Post-processing — initialized eagerly so every frame goes through the same
  // FBO pipeline.  This keeps lighting consistent whether DOF/bloom are active or not.
  let composer: EffectComposer | null = null
  let bloomPass: UnrealBloomPass | null = null
  let bokehPass: BokehPass | null = null
  let lastCardZ = 0 // cached card Z for DOF focus stability during transitions
  /** The shadowbox's own depth of field (when Tune's is off): back layers just soften. */
  const SHADOWBOX_BLUR = 0.006
  const focusPoint = new Vector3()
  const FSTOP_SCALE = 0.003 // maps f-stop to BokehPass aperture: aperture = FSTOP_SCALE / fStop
  const TONE_MAP: Record<ToneMappingAlgorithm, ToneMapping> = {
    aces: ACESFilmicToneMapping,
    agx: AgXToneMapping,
    neutral: NeutralToneMapping,
    none: NoToneMapping,
  }

  // Card state
  const cardMeshes = shallowRef<Mesh[]>([])
  let cardAngle = 0
  let cardLoader: ReturnType<typeof useCardLoader> | null = null
  let wallTexture: Texture | null = null
  let interiorTextures: InteriorTextures | null = null
  let dust: Points | null = null
  let controls: SceneControls | null = null
  // The set picker's packs, and the opened one dropping away while its cards are dealt
  let packs: PackParts | null = null
  let spentPacks: PackParts | null = null
  /** The cards stay hidden from opening a pack until the new hand is dealt. */
  let hideCards = false
  const packAnimator = new PackAnimator(
    () => store.packOpened(),
    (parts) => {
      if (scene) disposePacks(scene, parts)
      if (spentPacks === parts) spentPacks = null
    },
  )
  const mouseTilt = useMouseTilt()
  const gyroscope = useGyroscope()
  const pointerParallax = usePointerParallax()

  // Fan raycasting state
  const raycaster = new Raycaster()
  const mouseNDC = new Vector2()
  let lastHoveredFanIndex: number | null = null

  // Pack opening: custom intro origin for fan cards emerging from screen center
  let pendingIntroOrigin: { x: number; y: number; z: number } | null = null

  // Fan-zoom DOF: automatically engages DOF when a fan card is zoomed, fades out on unzoom
  let fanDofMaxBlur = 0
  let fanDofRamp: { startTime: number; duration: number; from: number; to: number } | null = null
  let prevZoomedFanIndex: number | string | null = null
  let prevUnzooming = false
  /** The shadowbox opening (to 1) or closing (to 0); `done` runs when it gets there. */
  let shadowboxRamp: { startTime: number; from: number; to: number; done?: () => void } | null = null

  // Delegates
  const mergeAnimator = new MergeAnimator(store)
  const cardNavigator = new CardNavigator(
    store,
    () => scene,
    cardMeshes,
    () => mergeAnimator.reset(),
  )
  const cardSceneBuilder = new CardSceneBuilder(store, () => cardLoader)
  const fanAnimator = new FanAnimator(store, cardSceneBuilder, startCardActivation)
  const stackAnimator = new StackAnimator(store)
  const binderAnimator = new BinderAnimator(
    store,
    () => scene,
    () => cardLoader,
    cardSceneBuilder,
    (meshes) => (cardMeshes.value = meshes),
  )
  const swipeGesture = useSwipeGesture({
    // The binder turns its pages with horizontal swipes, like a real one
    onSwipeLeft: () => {
      if (store.cardDisplayMode === 'binder') stepCard(1)
    },
    onSwipeRight: () => {
      if (store.cardDisplayMode === 'binder') stepCard(-1)
    },
    onSwipeUp: () => {
      if (store.cardDisplayMode !== 'stack') return
      if (stackAnimator.isIntroPlaying(cardMeshes.value) || stackAnimator.isSwiping) return
      stackAnimator.swipe(cardMeshes.value, 1)
    },
    onSwipeDown: () => {
      if (store.cardDisplayMode !== 'stack') return
      if (stackAnimator.isIntroPlaying(cardMeshes.value) || stackAnimator.isSwiping) return
      stackAnimator.swipe(cardMeshes.value, -1)
    },
  })

  function startCardActivation(mesh: Mesh) {
    if (mesh.userData.activationState !== 'pending') return
    const cardTex = mesh.userData.cardTexture as Texture
    const noiseTex = mesh.userData.noiseTexture as Texture | null
    const actMat = buildActivationMaterial(cardTex, noiseTex)
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((m) => m.dispose())
    } else {
      mesh.material.dispose()
    }
    mesh.material = actMat
    mesh.userData.activationState = 'activating'
    mesh.userData.activationStartTime = performance.now() * 0.001
  }

  function fanRaycast(clientX: number, clientY: number): number | null {
    if (store.cardDisplayMode !== 'fan' || !camera) return null
    mouseNDC.x = (clientX / window.innerWidth) * 2 - 1
    mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1
    raycaster.setFromCamera(mouseNDC, camera)
    const intersects = raycaster.intersectObjects(cardMeshes.value)
    return intersects.length > 0 ? (intersects[0]!.object.userData.fanIndex as number) : null
  }

  function binderParts(): BinderParts | null {
    return (scene?.userData.binder as BinderParts | undefined) ?? null
  }

  /** The binder pocket card under the pointer, or null. */
  function binderRaycast(clientX: number, clientY: number): string | null {
    const parts = binderParts()
    if (store.cardDisplayMode !== 'binder' || !camera || !parts) return null
    mouseNDC.x = (clientX / window.innerWidth) * 2 - 1
    mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1
    raycaster.setFromCamera(mouseNDC, camera)
    const hit = raycaster.intersectObjects(pocketMeshes(parts), false)[0]
    return (hit?.object.userData.cardId as string | null) ?? null
  }

  /** Whether the pointer is over the card taken out of the binder. */
  function hitsInspected(clientX: number, clientY: number): boolean {
    const mesh = binderAnimator.inspectedMesh
    if (!camera || !mesh) return false
    mouseNDC.x = (clientX / window.innerWidth) * 2 - 1
    mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1
    raycaster.setFromCamera(mouseNDC, camera)
    return raycaster.intersectObject(mesh, false).length > 0
  }

  function onBinderMouseMove(e: MouseEvent) {
    if (store.cardDisplayMode !== 'binder' || binderAnimator.inspectedId) return
    binderAnimator.setHighlight(binderRaycast(e.clientX, e.clientY))
  }

  /** Click (or tap) a pocket card to take it out; a click outside the held card puts it back. */
  function onBinderClick(e: MouseEvent) {
    if (store.cardDisplayMode !== 'binder' || e.button !== 0) return
    if (binderAnimator.inspectedId) {
      if (!hitsInspected(e.clientX, e.clientY)) binderAnimator.close()
      return
    }
    if (binderAnimator.isTurning) return
    const id = binderRaycast(e.clientX, e.clientY)
    if (id) binderAnimator.inspect(id)
  }

  /**
   * Bring the binder in line with the store: the page (clamped and
   * spread-aligned), a card to open from a link or search, the pockets'
   * thumbnails for this view and its neighbours. Never loads full fronts.
   */
  function syncBinder() {
    const loader = cardLoader
    if (store.cardDisplayMode !== 'binder' || !loader || !binderParts()) return
    const ids = CARD_CATALOG.value.map((c) => c.id)
    if (ids.length === 0) return
    const open = store.binderOpenCardId
    // A linked card this set doesn't have is dropped, not kept for the next set
    if (open) store.binderOpenCardId = null
    if (open && pageOf(ids, open) >= 0) {
      store.binderPage = viewStart(pageOf(ids, open), ids.length, store.isMobile)
      binderAnimator.refresh()
      binderAnimator.inspect(open)
    }
    const start = viewStart(store.binderPage, ids.length, store.isMobile)
    if (start !== store.binderPage) store.binderPage = start
    binderAnimator.refresh()
    void loader.loadThumbs(preloadIds(ids, start, store.isMobile))
    for (const id of viewIds(ids, start, store.isMobile)) {
      void loader.loadThumb(id).then(() => binderAnimator.refresh())
    }
  }

  function isFanIntroPlaying(): boolean {
    return fanAnimator.isIntroPlaying(cardMeshes.value)
  }

  function onFanMouseMove(e: MouseEvent) {
    if (isFanIntroPlaying()) return
    // Disable hover peeks while a card is zoomed
    if (fanAnimator.zoomedFanIndex !== null) return
    const hit = fanRaycast(e.clientX, e.clientY)
    if (hit !== lastHoveredFanIndex) {
      lastHoveredFanIndex = hit
      store.setHoveredFanCard(hit ?? null)
      if (hit != null) {
        const mesh = cardMeshes.value.find((m) => m.userData.fanIndex === hit)
        if (mesh) startCardActivation(mesh)
      }
    }
  }

  function onFanTouchStart(e: TouchEvent) {
    if (store.cardDisplayMode !== 'fan' || !camera || isFanIntroPlaying()) return
    // If zoomed, touching anywhere returns to fan
    if (fanAnimator.zoomedFanIndex !== null) {
      fanAnimator.startReturnToFan(cardMeshes.value)
      return
    }
    const touch = e.touches[0]
    if (!touch) return
    const hit = fanRaycast(touch.clientX, touch.clientY)
    if (hit != null) {
      store.setHoveredFanCard(hit)
      const mesh = cardMeshes.value.find((m) => m.userData.fanIndex === hit)
      if (mesh) startCardActivation(mesh)
    }
  }

  function onFanClick(e: MouseEvent) {
    if (store.cardDisplayMode !== 'fan' || !camera || fanAnimator.isZooming) return
    if (isFanIntroPlaying()) return

    // If a card is zoomed, clicking anywhere returns to fan
    if (fanAnimator.zoomedFanIndex !== null) {
      fanAnimator.startReturnToFan(cardMeshes.value)
      return
    }

    const hit = fanRaycast(e.clientX, e.clientY)
    if (hit != null) inspectFanCard(hit)
  }

  /** Zoom a fan card to the centre. Returns the mesh, or undefined if there is none. */
  function inspectFanCard(fanIndex: number) {
    const mesh = cardMeshes.value.find((m) => m.userData.fanIndex === fanIndex)
    if (!mesh) return
    // Ensure card is activated before zoom
    startCardActivation(mesh)
    fanAnimator.startZoom(mesh, fanIndex)
  }

  /**
   * Previous (-1) or next (1) card in whatever view is showing. In the fan it
   * moves the highlight along the hand, or swaps the inspected card.
   */
  function stepCard(dir: number) {
    if (store.sceneMode !== 'cards') return
    const meshes = cardMeshes.value
    switch (store.cardDisplayMode) {
      case 'fan': {
        const n = meshes.length
        if (n === 0 || isFanIntroPlaying() || fanAnimator.isZooming) return
        const zoomed = fanAnimator.zoomedFanIndex
        const from = zoomed ?? store.hoveredFanCard
        const next = from === null ? (dir > 0 ? 0 : n - 1) : (from + dir + n) % n
        if (zoomed !== null) {
          // The two transitions run side by side: one card returns, the next comes forward
          fanAnimator.startReturnToFan(meshes)
          inspectFanCard(next)
        } else {
          lastHoveredFanIndex = next
          store.setHoveredFanCard(next)
          const mesh = meshes.find((m) => m.userData.fanIndex === next)
          if (mesh) startCardActivation(mesh)
        }
        break
      }
      case 'stack':
        if (stackAnimator.isIntroPlaying(meshes) || stackAnimator.isSwiping) return
        stackAnimator.swipe(meshes, dir)
        break
      case 'binder':
        // Turns a spread (a page on a phone), or steps the held card along the set
        if (binderAnimator.inspectedId) binderAnimator.stepInspect(dir)
        else binderAnimator.turn(dir)
        break
      default:
        cardNavigator.navigate(dir)
        store.isSlideshowActive = false
    }
  }

  /** Send the inspected fan card back to the hand (or the binder's back to its pocket). */
  function closeInspect() {
    if (store.cardDisplayMode === 'binder') {
      binderAnimator.close()
      return
    }
    if (store.cardDisplayMode !== 'fan' || fanAnimator.isZooming) return
    fanAnimator.startReturnToFan(cardMeshes.value)
  }
  store.registerSceneActions({ stepCard })

  /** Click on empty box space → return to fan (desktop only). */
  function onSceneClick(e: MouseEvent) {
    if (store.isMobile) return
    if (e.button !== 0) return
    if (!camera) return

    // Fan mode with zoomed card: click empty space to un-zoom
    if (store.cardDisplayMode === 'fan' && fanAnimator.zoomedFanIndex !== null) {
      mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
      mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
      raycaster.setFromCamera(mouseNDC, camera)
      const hits = raycaster.intersectObjects(cardMeshes.value)
      if (hits.length > 0) return // card click handled by onFanClick
      fanAnimator.startReturnToFan(cardMeshes.value)
      return
    }

  }

  function init() {
    const container = containerRef.value
    if (!container) return

    scene = new Scene()
    scene.background = new Color(0x0a1628)

    renderer = new WebGLRenderer({ antialias: true })
    renderer.setSize(window.innerWidth, window.innerHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    // Blurred shadow maps: wide, soft edges that read as shade rather than as dark polygons
    renderer.shadowMap.type = VSMShadowMap
    // Linear output color space tells OutputPass to apply tone mapping only,
    // skipping linearToSRGB conversion.  Card shaders already output gamma-space
    // sRGB directly; an extra sRGB transfer would double-gamma them (milky look).
    renderer.outputColorSpace = LinearSRGBColorSpace
    renderer.toneMapping = TONE_MAP[store.config.toneMapping.algorithm]
    renderer.toneMappingExposure = Math.pow(2, store.config.toneMapping.exposure)
    container.appendChild(renderer.domElement)
    mouseTilt.attach(renderer.domElement)
    pointerParallax.attach(renderer.domElement)
    swipeGesture.attach(renderer.domElement)

    camera = new PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      store.config.nearPlane,
      store.config.farPlane,
    )

    // Create post-processing pipeline so every frame goes through the same
    // FBO chain — lighting stays consistent regardless of DOF/bloom state.
    initComposer()

    // Init card loader
    cardLoader = useCardLoader(renderer)

    // Register cache clear callback with the store
    store.registerCacheClear(() => {
      // Drop the binder's held card and empty its pockets before their textures go
      // (only in the binder: elsewhere the card list belongs to the fan, stack or single card)
      if (store.cardDisplayMode === 'binder') binderAnimator.reset()
      cardLoader?.clearCache()
      binderAnimator.refresh()
    })

    // Load iridescent textures for special illustration rare cards
    cardLoader.loadIriTextures()
    cardLoader.loadSparkleIriTextures()

    // Load birthday textures for double rare cards
    cardLoader.loadBirthdayTextures()

    // Load glitter texture for illustration rare cards
    cardLoader.loadGlitterTexture()

    // Load noise texture for master ball sparkle layer 2
    cardLoader.loadNoiseTexture()

    // Load grain texture for flatsilver-reverse foil surface
    cardLoader.loadGrainTexture()

    // Load card-back texture (the deck in the box wears it too)
    cardLoader.loadCardBackTexture().then(dressScene)

    // Load the scanned wood, linen and felt that line the box
    loadInteriorTextures().then((textures) => {
      interiorTextures = textures
      rebuildScene()
    })

    // Load wall texture for box interior
    const textureLoader = new TextureLoader()
    textureLoader.setCrossOrigin('anonymous')
    textureLoader.load(
      '151-pattern-default.webp',
      (texture) => {
        wallTexture = texture
        rebuildScene()
      },
      undefined,
      () => {
        console.warn('[useThreeScene] Failed to load wall texture: 151-pattern-default.webp')
        store.addToast('Texture "151-pattern-default.webp" could not be loaded')
        rebuildScene()
      },
    )

    // Set initial eye position
    const dims = store.dimensions
    store.eyePos.x = 0
    store.eyePos.y = 0
    store.eyePos.z = dims.eyeDefaultZ
    store.targetEye.x = 0
    store.targetEye.y = 0
    store.targetEye.z = dims.eyeDefaultZ

    // Load initial set catalog — switchSet updates CARD_CATALOG + currentCardId,
    // which triggers the displayCardIds watcher to load textures and rebuild.
    store.switchSet(store.currentSetId)

    // Also build immediately (without card textures if not ready yet)
    rebuildScene()

    // On HMR re-init, switchSet is a no-op (set already loaded) so the
    // displayCardIds watcher never fires. Load textures explicitly to restore cards.
    const ids = store.displayCardIds
    if (ids.length > 0) {
      loadForDisplay(ids).then(() => rebuildScene())
    }

    // Start render loop
    lastTime = performance.now() * 0.001
    animate()

    // Resize handler
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKeydown)
    renderer.domElement.addEventListener('mousemove', onFanMouseMove)
    renderer.domElement.addEventListener('click', onFanClick)
    renderer.domElement.addEventListener('click', onSceneClick)
    renderer.domElement.addEventListener('touchstart', onFanTouchStart)
    renderer.domElement.addEventListener('mousemove', onBinderMouseMove)
    renderer.domElement.addEventListener('click', onBinderClick)
  }

  /**
   * Load what the current view needs before it can show `ids`. The fan only
   * needs the fronts to appear; the masks and etch foils (two thirds of the
   * bytes) follow in the background and each card's holo shader waits for them.
   */
  function loadForDisplay(ids: string[]): Promise<void> {
    const loader = cardLoader
    // The binder's pockets use thumbnails (syncBinder), never full fronts
    if (!loader || store.cardDisplayMode === 'binder') return Promise.resolve()
    // A shadowbox card waits for its layers too
    if (store.shadowboxShown) {
      return Promise.all([
        loader.loadCards(ids),
        loader.loadShadowbox(store.currentSetId, ids[0]!),
      ]).then(() => {})
    }
    if (store.cardDisplayMode !== 'fan') return loader.loadCards(ids)
    return loader.loadFronts(ids).then(() => {
      void loader.loadCards(ids)
    })
  }

  /** Dress the box, its props and the binder for the current set, in place. */
  function dressScene() {
    if (!scene) return
    const room = roomFor(store.currentSetId)
    applyRoom(scene, room, wallTexture)
    const binder = binderParts()
    if (binder) restyleBinder(binder, room.binder)
    dressProps(scene, packTexture(store.currentSetId), cardLoader?.getCardBackTexture() ?? null)
  }

  function rebuildScene() {
    if (!scene) return
    perfTracker.markRebuildStart()

    // Clear scene (a card held out of the binder comes straight back out after)
    const held = store.cardDisplayMode === 'binder' ? binderAnimator.inspectedId : null
    binderAnimator.reset()
    const binder = binderParts()
    if (binder) disposeBinder(scene, binder)
    // Pocket thumbnails are only kept while the binder shows
    if (store.cardDisplayMode !== 'binder') void cardLoader?.loadThumbs([])
    // The picker is built again by the next frame's syncPicker; a pack mid-opening skips ahead
    for (const parts of [packs, spentPacks]) if (parts) disposePacks(scene, parts)
    const wasOpening = packAnimator.isOpening && store.packOpeningPhase === 'opening'
    packs = spentPacks = null
    packAnimator.detach()
    if (wasOpening) store.packOpened()
    while (scene.children.length) scene.remove(scene.children[0]!)
    cardMeshes.value = []
    fanAnimator.reset()
    stackAnimator.reset()

    const dims = store.dimensions
    const renderMode = store.renderMode

    // Build box shell
    buildBoxShell(
      scene,
      dims,
      renderMode,
      wallTexture,
      store.config.lights,
      interiorTextures,
      roomFor(store.currentSetId),
    )

    // Air: shade toward the back, and dust (not on phones, where the card fills the view)
    dust = null
    if (renderMode === 'solid') {
      buildDepthShade(scene, dims)
      if (!store.isMobile) dust = buildDust(scene, dims)
    }

    // Furniture mode
    if (store.sceneMode === 'furniture') {
      const origRandom = Math.random
      Math.random = mulberry32(store.sceneSeed)
      populateFurniture(scene, dims, renderMode)
      Math.random = origRandom
    }

    // Card mode
    scene.userData.props = undefined
    if (controls) disposeControls(controls)
    controls = null
    if (store.sceneMode === 'cards') {
      if (renderMode === 'solid') {
        if (!store.isMobile) controls = buildControls(scene, dims)
        buildProps(
          scene,
          dims,
          packTexture(store.currentSetId),
          cardLoader?.getCardBackTexture() ?? null,
        )
      }
      const origin = pendingIntroOrigin
      pendingIntroOrigin = null
      cardMeshes.value = cardSceneBuilder.build(scene!, cardAngle, origin)
      hideCards = store.packOpeningPhase === 'opening' || store.packOpeningPhase === 'waiting-load'
      syncBinder()
      if (held && store.cardDisplayMode === 'binder') binderAnimator.inspect(held, true)
    }

    perfTracker.markRebuildEnd()
  }

  /** Remove only card meshes and rebuild them, preserving lights/box/furniture. */
  function rebuildCardsOnly() {
    if (!scene || store.sceneMode !== 'cards') return
    // The binder stays built; its pockets are re-textured in place
    if (store.cardDisplayMode === 'binder') {
      syncBinder()
      return
    }
    // Left the binder without a full rebuild (opening a pack skips it): take the binder down
    const binder = binderParts()
    if (binder) {
      binderAnimator.reset()
      disposeBinder(scene, binder)
      void cardLoader?.loadThumbs([])
    }

    // Remove existing card meshes from scene
    for (const mesh of cardMeshes.value) {
      scene.remove(mesh)
      mesh.userData.dispose?.(scene)
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose())
      } else {
        mesh.material.dispose()
      }
      mesh.geometry.dispose()
    }
    cardMeshes.value = []
    fanAnimator.reset()
    stackAnimator.reset()

    // Rebuild card meshes only
    const origin = pendingIntroOrigin
    pendingIntroOrigin = null
    cardMeshes.value = cardSceneBuilder.build(scene, cardAngle, origin)
    hideCards = false
    cardNavigator.onSceneRebuilt()
  }

  function updateOffAxisCamera(ex: number, ey: number, ez: number) {
    if (!camera || ez <= 0) return

    const dims = store.dimensions
    const near = store.config.nearPlane
    const far = store.config.farPlane
    const { screenW, screenH } = dims

    const screenLeft = -screenW / 2
    const screenRight = screenW / 2
    const screenBottom = -screenH / 2
    const screenTop = screenH / 2

    const n_over_d = near / ez

    const left = (screenLeft - ex) * n_over_d
    const right = (screenRight - ex) * n_over_d
    const bottom = (screenBottom - ey) * n_over_d
    const top = (screenTop - ey) * n_over_d

    camera.position.set(ex, ey, ez)
    camera.lookAt(ex, ey, 0)
    camera.projectionMatrix.makePerspective(left, right, top, bottom, near, far)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    // Projections made before the render this frame (the scene controls) need the new view matrix
    camera.updateMatrixWorld()
  }

  /** Create the post-processing composer.  Called once during init() so every
   *  frame renders through the same FBO pipeline — no visual pop when DOF or
   *  bloom activates later.  Passes that are not currently needed run in
   *  passthrough mode (bloom disabled, bokeh maxblur=0). */
  function initComposer() {
    if (composer || !renderer || !scene || !camera) return
    // Let EffectComposer auto-create render targets at the correct physical
    // pixel size (CSS size × devicePixelRatio). No MSAA on FBOs — the DOF
    // blur smooths out-of-focus edges, and MSAA at Retina resolution is costly.
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))

    // Bloom pass — slots between RenderPass and BokehPass
    bloomPass = new UnrealBloomPass(
      new Vector2(window.innerWidth, window.innerHeight),
      store.config.bloom.strength,
      store.config.bloom.radius,
      store.config.bloom.threshold,
    )
    bloomPass.enabled = store.config.bloom.enabled
    composer.addPass(bloomPass)

    bokehPass = new BokehPass(scene, camera, {
      focus: 500,
      aperture: FSTOP_SCALE / store.config.dof.fStop,
      maxblur: 0, // starts as passthrough — DOF ramps in when needed
    })
    composer.addPass(bokehPass)

    // OutputPass applies tone mapping from renderer.toneMapping / toneMappingExposure.
    // Three.js r182 skips per-material tone mapping on FBO renders (WebGLPrograms.js
    // checks currentRenderTarget === null), so OutputPass is the only way to get tone
    // mapping in the compositor pipeline.  SRGB transfer is disabled via
    // renderer.outputColorSpace = LinearSRGBColorSpace to avoid double-gamma on card
    // ShaderMaterials which already output gamma-space sRGB in gl_FragColor.
    composer.addPass(new OutputPass())
  }

  function animate() {
    animationId = requestAnimationFrame(animate)
    if (!renderer || !scene || !camera) return

    const time = performance.now() * 0.001
    const dt = Math.min(time - lastTime, 0.1)
    lastTime = time

    // Smooth eye position toward target
    const s = store.config.smoothing
    store.eyePos.x += (store.targetEye.x - store.eyePos.x) * s
    store.eyePos.y += (store.targetEye.y - store.eyePos.y) * s
    store.eyePos.z += (store.targetEye.z - store.eyePos.z) * s

    // Update off-axis camera
    updateOffAxisCamera(store.eyePos.x, store.eyePos.y, store.eyePos.z)

    // Spotlight (fixed position — intensity updated below)
    const spotlight = scene.getObjectByName('headSpotlight') as SpotLight | undefined

    // Update tilt springs (gyroscope or mouse)
    const tilt = gyroscope.isActive.value ? gyroscope : mouseTilt
    tilt.update(dt)

    // Auto-rotate cards
    const meshes = cardMeshes.value
    if (meshes.length > 0 && store.config.cardSpinSpeed !== 0) {
      cardAngle += store.config.cardSpinSpeed * (Math.PI / 180) * dt
    }

    const baseRotY = cardAngle + (store.cardTransform.rotY * Math.PI) / 180

    if (store.cardDisplayMode === 'fan') {
      fanAnimator.tick(meshes, time, dt, tilt.state)
    } else if (store.cardDisplayMode === 'stack') {
      stackAnimator.tick(meshes, time, dt, tilt.state)
    } else if (store.cardDisplayMode === 'binder') {
      binderAnimator.tick(time, dt, tilt.state)
    } else {
      for (const mesh of meshes) {
        mesh.rotation.x = tilt.state.rotateX
        const explodeRotY = mesh.userData.explodeRotationY || 0
        mesh.rotation.y = baseRotY + tilt.state.rotateY + explodeRotY
      }
    }

    syncControls()
    syncPicker(time, dt)

    // ── Fan-zoom DOF: detect zoom state changes and ramp DOF in/out ──
    // (the binder's held card does the same)
    const inBinder = store.cardDisplayMode === 'binder'
    if (store.cardDisplayMode === 'fan' || inBinder) {
      const zoomed = inBinder ? binderAnimator.inspectedId : fanAnimator.zoomedFanIndex
      const unzooming = inBinder
        ? binderAnimator.isReturning && !binderAnimator.inspectedId
        : fanAnimator.isUnzooming
      // Zoom-in completed (a card just arrived at the centre, from the fan or
      // in place of the previously inspected card)
      if (zoomed !== null && zoomed !== prevZoomedFanIndex) {
        fanDofRamp = { startTime: time, duration: 1.0, from: fanDofMaxBlur, to: store.config.dof.maxBlur }
      }
      // Unzoom started (transition just began — DOF fades during the spin-back)
      if (!prevUnzooming && unzooming) {
        fanDofRamp = { startTime: time, duration: 1.0, from: fanDofMaxBlur, to: 0 }
      }
      prevZoomedFanIndex = zoomed
      prevUnzooming = unzooming
    } else {
      // Left fan mode — kill any ramp immediately
      if (fanDofMaxBlur > 0 || fanDofRamp) {
        fanDofMaxBlur = 0
        fanDofRamp = null
      }
      prevZoomedFanIndex = null
      prevUnzooming = false
    }
    // Advance fan DOF ramp
    if (fanDofRamp) {
      const rampT = Math.min((time - fanDofRamp.startTime) / fanDofRamp.duration, 1.0)
      // Ease-in-out cubic — gradual onset and settle, avoids abrupt blur appearance
      const ease = rampT < 0.5
        ? 4 * rampT * rampT * rampT
        : 1 - Math.pow(-2 * rampT + 2, 3) / 2
      fanDofMaxBlur = fanDofRamp.from + (fanDofRamp.to - fanDofRamp.from) * ease
      if (rampT >= 1.0) {
        fanDofMaxBlur = fanDofRamp.to
        fanDofRamp = null
      }
    }

    // The idle float is decoration, so it yields to the "reduce motion" setting
    const idleFloat =
      store.cardDisplayMode === 'single' && store.isIdleFloatActive && !prefersReducedMotion.value

    // Idle float rotation — applied before shader uniforms so the holo effect
    // sees the card's actual tilted orientation (position offsets applied later,
    // after merge animator which does absolute position.set())
    if (idleFloat) {
      for (const mesh of meshes) {
        mesh.rotation.y += Math.sin(time * 0.7) * 0.14
        mesh.rotation.x += Math.sin(time * 0.9 + 0.5) * 0.025
      }
    }

    // Update holo shader uniforms for all cards
    updateShaderUniforms(
      meshes,
      time,
      store.eyePos,
      store.dimensions,
      store.cardDisplayMode,
      store.singleCardSize,
      store.config.cardSize,
    )

    // Animate card transitions (departing fade-out + push-back, arriving fade-in)
    cardNavigator.tick(time)

    // Animate merge/explode for single card layers
    mergeAnimator.tick(meshes)

    // The shadowbox opens out of the flat card and folds back into it
    const box = meshes[0]?.userData.shadowbox ? meshes[0] : null
    if (shadowboxRamp) {
      const t = Math.min((time - shadowboxRamp.startTime) / SHADOWBOX_STYLE.openSeconds, 1)
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      if (box) setShadowboxOpen(box, shadowboxRamp.from + (shadowboxRamp.to - shadowboxRamp.from) * ease)
      if (t >= 1 || !box) {
        const done = shadowboxRamp.done
        shadowboxRamp = null
        done?.()
      }
    }

    // Idle float position offsets — applied after merge animator (which does absolute position.set())
    if (idleFloat) {
      const dims = store.dimensions
      const amp = dims.screenH * 0.012
      for (const mesh of meshes) {
        if (mesh.userData.home) mesh.position.copy(mesh.userData.home)
        mesh.position.x += Math.sin(time * 1.9) * amp * 1.2
        mesh.position.y += 1.0 + Math.sin(time * 1.4 + 1.0) * amp
      }
    }

    // Animate scene objects
    scene.traverse((obj) => {
      if (obj.userData.animate) obj.userData.animate(time)
    })

    // Smooth dim/brighten lights in solid mode
    const dimRate = 0.03
    const ambient = scene.getObjectByName('solidAmbient') as AmbientLight | undefined
    const dirLight = scene.getObjectByName('solidDir') as DirectionalLight | undefined
    const back = scene.getObjectByName('solidBack') as PointLight | undefined
    if (ambient && dirLight && back) {
      const targetA = store.isDimmed ? 0.02 : store.config.lights.ambientIntensity
      const targetD = store.isDimmed ? 0.0 : store.config.lights.directionalIntensity
      const targetB = store.isDimmed ? 3.5 : store.config.lights.backlightIntensity
      ambient.intensity += (targetA - ambient.intensity) * dimRate
      dirLight.intensity += (targetD - dirLight.intensity) * dimRate
      back.intensity += (targetB - back.intensity) * dimRate
    }

    // The painted surfaces' own glow dims with the lamps
    const glows = (scene.userData.glowMaterials ?? []) as [MeshStandardMaterial, number][]
    for (const [material, lit] of glows) {
      material.emissiveIntensity +=
        ((store.isDimmed ? 0.02 : lit) - material.emissiveIntensity) * dimRate
    }

    // Track dim transition for candle stagger timing
    if (store.isDimmed && !wasDimmed) dimStartTime = time
    wasDimmed = store.isDimmed

    // Animate candle lights + flames (staggered on, together off, with flicker)
    for (let i = 0; i < 5; i++) {
      const candle = scene.getObjectByName(`candle${i}`) as PointLight | undefined
      const flame = scene.getObjectByName(`candleFlame${i}`) as Mesh | undefined
      if (!candle) continue
      if (store.isDimmed) {
        const elapsed = time - dimStartTime
        const delay = i * 0.3
        const baseTarget = elapsed > delay ? 0.8 : 0
        const flicker = baseTarget * (0.9 + 0.1 * Math.sin(time * (3 + i * 0.7)))
        candle.intensity += (flicker - candle.intensity) * dimRate
        // Flame visibility + wobble
        if (flame) {
          const targetOpacity = baseTarget > 0 ? 0.9 : 0
          const mat = flame.material as { opacity: number }
          mat.opacity += (targetOpacity - mat.opacity) * dimRate
          const scaleFlicker = 0.85 + 0.15 * Math.sin(time * (4 + i * 1.1))
          flame.scale.set(scaleFlicker, 0.9 + 0.2 * Math.sin(time * (3.5 + i * 0.9)), scaleFlicker)
        }
      } else {
        candle.intensity += (0 - candle.intensity) * dimRate
        if (flame) {
          const mat = flame.material as { opacity: number }
          mat.opacity += (0 - mat.opacity) * dimRate
        }
      }
    }

    // Update spotlight from config
    if (spotlight) {
      const targetSpot = store.isDimmed ? 0 : store.config.lights.spotlightIntensity
      spotlight.intensity += (targetSpot - spotlight.intensity) * dimRate
      const { screenW, screenH, boxD } = store.dimensions
      const spotX = store.config.lights.spotlightX
      const spotY = store.config.lights.spotlightY
      spotlight.position.set(
        (screenW / 2) * spotX,
        (screenH / 2) * spotY,
        boxD * 0.1,
      )
      spotlight.target.position.set(
        -(screenW / 2) * spotX * 0.4,
        -(screenH / 2) * spotY * 0.2,
        -boxD * 0.6,
      )
      spotlight.target.updateMatrixWorld()
      spotlight.angle = (store.config.lights.spotlightAngle * Math.PI) / 180
      spotlight.penumbra = store.config.lights.spotlightPenumbra
    }

    // Dust is pure ambient motion, so reduced motion turns it off too
    if (dust && spotlight) {
      dust.visible = store.dustMotes && !prefersReducedMotion.value
      if (dust.visible) tickDust(dust, store.dimensions, time, dt, spotlight, store.isDimmed)
    }

    // Render — always through the compositor so the FBO pipeline is identical
    // whether DOF/bloom are active or not (consistent lighting).
    // A shadowbox focuses on its subject; the blur grows as the box opens
    const shadowboxOpen = box ? (box.userData.open as number) : 0
    const dofManual =
      (store.config.dof.enabled || shadowboxOpen > 0.01) && store.cardDisplayMode === 'single'
    const fanDofActive = fanDofMaxBlur > 0 || fanDofRamp !== null ||
      (store.cardDisplayMode === 'fan' && (fanAnimator.zoomedFanIndex !== null || fanAnimator.isZooming)) ||
      (inBinder && binderAnimator.inspectedId !== null)
    const dofActive = dofManual || fanDofActive
    const bloomActive = store.config.bloom.enabled

    if (composer && bokehPass && bloomPass) {
      // Bloom — toggle per frame and push parameters
      bloomPass.enabled = bloomActive
      if (bloomActive) {
        bloomPass.strength = store.config.bloom.strength
        bloomPass.radius = store.config.bloom.radius
        bloomPass.threshold = store.config.bloom.threshold
      }

      // DOF — passthrough (maxblur=0) when inactive
      const u = bokehPass.uniforms as Record<string, { value: number }>
      if (dofActive) {
        // Focus on the zoomed fan card (or first mesh for single mode)
        let focusZ = lastCardZ
        if (fanDofActive) {
          const zoomedMesh = inBinder
            ? binderAnimator.inspectedMesh
            : meshes.find((m) => m.userData.fanIndex === fanAnimator.zoomedFanIndex)
          if (zoomedMesh) focusZ = zoomedMesh.position.z
        } else if (box) {
          focusZ = (shadowboxSubject(box) ?? box).getWorldPosition(focusPoint).z
        } else if (meshes.length > 0) {
          focusZ = meshes[0]!.position.z
        }
        lastCardZ = focusZ
        const focusDist = Math.abs(camera.position.z - focusZ) + store.config.dof.focusOffset
        u['focus']!.value = focusDist
        u['aperture']!.value = FSTOP_SCALE / store.config.dof.fStop
        u['maxblur']!.value = fanDofActive
          ? fanDofMaxBlur
          : store.config.dof.enabled
            ? store.config.dof.maxBlur
            : SHADOWBOX_BLUR * shadowboxOpen
      } else {
        u['maxblur']!.value = 0
      }

      renderer!.toneMapping = TONE_MAP[store.config.toneMapping.algorithm]
      renderer!.toneMappingExposure = Math.pow(2, store.config.toneMapping.exposure)
      composer.render()
    }

    perfTracker.sampleFrame()
    perfTracker.sampleRendererInfo(renderer.info)
  }

  /**
   * The dock's previous, next and plinth as objects in the box (single view):
   * stand the tiles beside the card, lay the transparent HTML buttons over
   * them, fit the plinth under the dock, and show hover, focus and press.
   */
  function syncControls() {
    if (!controls || !camera) return
    // Exploded layers (M) spread across where the tiles stand, so the tiles step aside meanwhile
    const wanted = store.sceneControls && mergeAnimator.isMerged
    const prevEl = wanted ? document.querySelector<HTMLElement>('[data-scene-control="prev"]') : null
    const nextEl = wanted ? document.querySelector<HTMLElement>('[data-scene-control="next"]') : null
    const dockEl = wanted ? document.querySelector<HTMLElement>('[data-scene-control="dock"]') : null
    const on = !!prevEl && !!nextEl && !!dockEl
    showControls(controls, on)
    if (!on) return
    // Read the layout before writing the buttons' positions, so it isn't laid out twice a frame
    const dockRect = dockEl!.getBoundingClientRect()

    const dims = store.dimensions
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const cardH = dims.screenH * store.singleCardSize
    const state = (el: HTMLElement): ControlState => ({
      hover: el.matches(':hover, :focus-visible'),
      press: el.matches(':active'),
    })
    placeTiles(
      controls,
      {
        x: (store.cardTransform.x / 100) * dims.screenW,
        y: (store.cardTransform.y / 100) * dims.screenH,
        z: -(store.cardTransform.z / 100) * dims.boxD,
        width: cardH * CARD_ASPECT,
      },
      { prev: state(prevEl!), next: state(nextEl!) },
      prefersReducedMotion.value,
    )
    for (const [tile, el] of [
      [controls.prev, prevEl!],
      [controls.next, nextEl!],
    ] as const) {
      const r = screenRect(tile, camera, viewport)
      el.style.setProperty('--x', `${r.left + r.width / 2}px`)
      el.style.setProperty('--y', `${r.top + r.height / 2}px`)
      el.style.setProperty('--size', `${Math.max(44, r.width)}px`)
    }
    fitPlinth(controls, dims, dockRect, viewport)
  }

  /**
   * The set picker: build its packs when it opens and take them down when it
   * closes, hide the cards and the binder behind it, animate the packs and move
   * the picker's HTML buttons over them (BoosterPackModal).
   */
  function syncPicker(time: number, dt: number) {
    if (!scene || !camera) return
    const wanted = store.showBoosterModal
    // Not mid-opening: a resize then rebuilds the scene and the cards deal straight away
    if (wanted && !packs && !packAnimator.isOpening && store.packOpeningPhase === 'idle') {
      packs = buildPackRow(
        scene,
        store.dimensions,
        SET_REGISTRY.map((d) => d.id),
        {
          single: store.packPickerSingle,
          plain: store.renderMode === 'xray',
          currentSetId: store.currentSetId,
          labels: Object.fromEntries(SET_REGISTRY.map((d) => [d.id, d.label])),
        },
      )
      packAnimator.attach(packs)
    } else if (!wanted && packs && !packAnimator.isOpening) {
      disposePacks(scene, packs)
      packAnimator.detach()
      packs = null
    }

    const covered = wanted || hideCards
    for (const mesh of cardMeshes.value) mesh.visible = !covered
    const binder = binderParts()
    if (binder) binder.root.visible = !covered
    // The props would stand among the picker's packs: the set's pack in the corner, the deck and the dice
    const props = scene.userData.props as PropParts | undefined
    if (props) {
      const prop = props.pack
      prop.visible = !wanted && !!prop.material.map
      for (const mesh of props.others) mesh.visible = !wanted
    }

    const live = packs ?? spentPacks
    if (!live) return
    const ids = live.packs.map((p) => p.setId)
    const focus = store.packPickerFocus
    packAnimator.tick(
      time,
      dt,
      new Set(focus && !store.packPickerSingle ? [focus] : []),
      Math.max(0, focus ? ids.indexOf(focus) : 0),
      prefersReducedMotion.value,
    )
    tickPackLights(live, store.isDimmed, dt)
    if (!packs) return
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    for (const pack of packs.packs) {
      const el = document.querySelector<HTMLElement>(`[data-pack="${pack.setId}"]`)
      if (!el) continue
      const r = packScreenRect(packs, pack, camera, viewport)
      // Whole pixels: the buttons only take clicks and show the focus ring, which shouldn't shimmer
      el.style.setProperty('--x', `${Math.round(r.left + r.width / 2)}px`)
      el.style.setProperty('--y', `${Math.round(r.top + r.height / 2)}px`)
      el.style.setProperty('--w', `${Math.round(r.width)}px`)
      el.style.setProperty('--h', `${Math.round(r.height)}px`)
    }
  }

  function onKeydown(e: KeyboardEvent) {
    // Leave typing and focused controls alone (Space and Enter press buttons)
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
    if (store.sceneMode !== 'cards' || e.metaKey || e.ctrlKey || e.altKey) return
    // The cards are hidden behind the set picker, which has its own keys
    if (store.showBoosterModal) return
    const mode = store.cardDisplayMode
    switch (e.key) {
      case 'ArrowRight':
      case 'n':
        stepCard(1)
        break
      case 'ArrowLeft':
      case 'b':
        stepCard(-1)
        break
      case 'Escape':
        closeInspect()
        break
      case 'ArrowDown':
      case 'ArrowUp':
        // Binder: walk the highlight through the visible cards in reading order
        if (mode !== 'binder') return
        binderAnimator.moveHighlight(e.key === 'ArrowDown' ? 1 : -1)
        e.preventDefault()
        break
      case 'Enter':
        if (tag === 'BUTTON') return
        if (mode === 'binder') {
          // The highlighted card, or the first one showing
          if (binderAnimator.inspectedId || binderAnimator.isTurning) return
          const ids = CARD_CATALOG.value.map((c) => c.id)
          const id =
            binderAnimator.highlightId ?? viewIds(ids, store.binderPage, store.isMobile)[0]
          if (id) binderAnimator.inspect(id)
          return
        }
        if (mode !== 'fan' || store.hoveredFanCard === null) return
        if (fanAnimator.zoomedFanIndex === null && !fanAnimator.isZooming && !isFanIntroPlaying()) {
          inspectFanCard(store.hoveredFanCard)
        }
        break
      case ' ':
        if (tag === 'BUTTON') return
        if (mode !== 'single') return
        store.toggleSlideshow()
        e.preventDefault()
        break
      default:
        mergeAnimator.handleKeydown(e, cardMeshes.value.length)
    }
  }

  function onResize() {
    if (!renderer) return
    store.updateViewport(window.innerWidth, window.innerHeight)
    renderer.setSize(window.innerWidth, window.innerHeight)
    composer?.setSize(window.innerWidth, window.innerHeight)
    rebuildScene()
  }

  // Watch for config changes that need rebuilds
  watch(
    () => [
      store.sceneMode,
      store.renderMode,
      store.sceneSeed,
      store.rebuildCounter,
      store.config.screenWidthCm,
      store.config.screenHeightCm,
      store.config.viewingDistanceCm,
      store.config.boxDepthRatio,
      store.config.cardSize,
      store.singleCardSize,
      store.cardDisplayMode,
    ],
    () => {
      // During pack opening, the cascade phase handles the rebuild with intro origin
      const phase = store.packOpeningPhase
      if (phase === 'opening' || phase === 'waiting-load') return
      rebuildScene()
    },
  )

  // Watch card transform changes (reposition all cards)
  watch(
    () => [
      store.cardTransform.x,
      store.cardTransform.y,
      store.cardTransform.z,
      store.cardTransform.rotY,
    ],
    () => {
      const mode = store.cardDisplayMode
      if (mode === 'fan' || mode === 'stack' || mode === 'binder') return
      const meshes = cardMeshes.value
      if (!meshes.length) return
      const dims = store.dimensions
      const baseRotY = cardAngle + (store.cardTransform.rotY * Math.PI) / 180
      const centerX = (store.cardTransform.x / 100) * dims.screenW
      const cy = (store.cardTransform.y / 100) * dims.screenH
      const cz = -(store.cardTransform.z / 100) * dims.boxD

      const cardH = dims.screenH * store.singleCardSize
      const cardW = cardH * CARD_ASPECT
      const zGap = dims.boxD * 0.08
      const xGap = cardW * 0.35
      const n = meshes.length
      meshes.forEach((mesh, i) => {
        const xOff = n > 1 ? (i - 1) * xGap : 0
        mesh.position.set(centerX + xOff, cy, cz - i * zGap)
        mesh.rotation.y = baseRotY
      })
    },
  )

  // Watch display card selection changes (load + rebuild with transition)
  watch(
    () => store.displayCardIds,
    (ids) => {
      if (!cardLoader || ids.length === 0) return
      // During pack opening, the cascade phase handles the rebuild with intro origin
      const phase = store.packOpeningPhase
      if (phase === 'opening' || phase === 'waiting-load') return
      // The binder re-textures its pockets in place, no rebuild per page
      if (store.cardDisplayMode === 'binder') {
        syncBinder()
        return
      }
      loadForDisplay(ids).then(() => {
        rebuildCardsOnly()
      })
    },
  )

  // The shadowbox toggle: load the card's layers and open the box out of the
  // flat card, or fold it back flat and rebuild the plain card. Only the
  // toggle animates; changing card just rebuilds.
  watch(
    () => store.shadowboxShown,
    (shown) => {
      if (!cardLoader || store.cardDisplayMode !== 'single') return
      const animate = store.canShadowbox && !prefersReducedMotion.value
      const now = () => performance.now() * 0.001
      if (shown) {
        loadForDisplay(store.displayCardIds).then(() => {
          if (!store.shadowboxShown) return
          rebuildCardsOnly()
          const box = cardMeshes.value[0]
          if (!animate || !box?.userData.shadowbox) return
          setShadowboxOpen(box, 0)
          shadowboxRamp = { startTime: now(), from: 0, to: 1 }
        })
        return
      }
      const flat = () => {
        if (store.shadowboxShown) return
        cardLoader?.releaseShadowbox()
        loadForDisplay(store.displayCardIds).then(() => rebuildCardsOnly())
      }
      const box = cardMeshes.value[0]
      if (animate && box?.userData.shadowbox) {
        shadowboxRamp = { startTime: now(), from: box.userData.open as number, to: 0, done: flat }
      } else {
        shadowboxRamp = null
        flat()
      }
    },
  )

  // The binder fits itself above the bottom stack: refit when the camera prompt comes or goes
  watch(
    () => store.showInstructions,
    () => {
      const phase = store.packOpeningPhase
      if (store.cardDisplayMode !== 'binder' || phase === 'opening' || phase === 'waiting-load') return
      rebuildScene()
    },
    { flush: 'post' },
  )

  // A deep link or a search result asks the binder to open a card
  watch(() => store.binderOpenCardId, syncBinder)

  // Watch pack opening phase — set intro origin and trigger rebuild when cascade starts
  watch(
    () => store.packOpeningPhase,
    (phase) => {
      if (phase === 'opening') {
        // The chosen pack comes forward and tears open; the old cards go meanwhile
        hideCards = true
        const setId = store.packPickerFocus
        if (!setId || !packAnimator.choose(setId, performance.now() * 0.001, prefersReducedMotion.value)) {
          store.packOpened()
        }
      }
      if (phase === 'cascade') {
        // The cards come out of the opened pack's mouth (or the middle of the screen without one)
        const dims = store.dimensions
        const mouth = packAnimator.mouth()
        pendingIntroOrigin = mouth
          ? { x: mouth.x, y: mouth.y, z: mouth.z }
          : {
              x: (store.cardTransform.x / 100) * dims.screenW,
              y: (store.cardTransform.y / 100) * dims.screenH,
              z: -(store.cardTransform.z / 100) * dims.boxD,
            }
        // The rest of the picker goes and the spent pack drops away
        spentPacks = packAnimator.spend(performance.now() * 0.001)
        if (!spentPacks && packs && scene) disposePacks(scene, packs)
        packs = null

        // If textures are already loaded, trigger rebuild immediately
        if (cardLoader && store.displayCardIds.length > 0) {
          loadForDisplay(store.displayCardIds).then(() => {
            rebuildCardsOnly()
          })
        }
      }
    },
  )

  // Each set has its own room; redress the box in place when the set changes
  // (during pack opening this happens behind the modal)
  watch(() => store.currentSetId, dressScene)

  // Register shader uniform watchers (push store config changes to shader uniforms)
  useUniformWatchers(store, cardMeshes)

  // Register the slideshow timer
  const sceneTimers = useSceneTimers(store, cardNavigator)

  function dispose() {
    if (animationId !== null) cancelAnimationFrame(animationId)
    sceneTimers.dispose()
    window.removeEventListener('resize', onResize)
    window.removeEventListener('keydown', onKeydown)
    renderer?.domElement.removeEventListener('mousemove', onFanMouseMove)
    renderer?.domElement.removeEventListener('click', onFanClick)
    renderer?.domElement.removeEventListener('click', onSceneClick)
    renderer?.domElement.removeEventListener('touchstart', onFanTouchStart)
    renderer?.domElement.removeEventListener('mousemove', onBinderMouseMove)
    renderer?.domElement.removeEventListener('click', onBinderClick)
    mouseTilt.detach()
    pointerParallax.detach()
    swipeGesture.detach()
    gyroscope.stop()
    bloomPass?.dispose()
    bokehPass?.dispose()
    composer?.dispose()
    renderer?.dispose()
  }

  onBeforeUnmount(() => {
    dispose()
  })

  // Expose card mesh data for e2e test introspection (dev only)
  if (import.meta.env.DEV) {
    ;(window as unknown as Record<string, unknown>).__POKEBOX_DEBUG__ = {
      getCardMeshes: () =>
        cardMeshes.value.map((m) => ({
          id: m.userData.cardId as string,
          fanIndex: m.userData.fanIndex as number | undefined,
          x: m.position.x,
          y: m.position.y,
          z: m.position.z,
          scaleX: m.scale.x,
          rotY: m.rotation.y,
        })),
      getBinderState: () => ({
        page: store.binderPage,
        inspected: binderAnimator.inspectedId,
        turning: binderAnimator.isTurning,
        pockets: (binderParts()?.pages ?? []).map((p) =>
          p.pockets.map((m) => (m.visible ? (m.userData.cardId as string) : null)),
        ),
      }),
      getFanDofState: () => ({
        fanDofMaxBlur,
        ramping: fanDofRamp !== null,
        zoomedFanIndex: fanAnimator.zoomedFanIndex,
      }),
    }
  }

  return { init, rebuildScene, dispose, gyroscope }
}
