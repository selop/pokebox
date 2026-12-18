import { computed, reactive, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type {
  AppConfig,
  CardDisplayMode,
  CardTransform,
  DerivedDimensions,
  EyePosition,
  InputMode,
  RenderMode,
  SceneMode,
  ShaderConfigs,
  TrackingError,
  TunePage,
} from '@/types'
import { readTrackingPref } from '@/utils/trackingPrefs'
import {
  loadPersistedState,
  mergeKnown,
  savePersistedState,
  type PersistedState,
} from '@/utils/persistedState'
import { CARD_DEFAULTS, DEFAULT_CARD, DEFAULT_CONFIG, STARTUP_CARD_ID } from '@/data/defaults'
import { CARD_CATALOG, loadSetCatalog, SET_REGISTRY } from '@/data/cardCatalog'
import { mulberry32 } from '@/three/utils'
import { pickHighlights } from '@/data/highlights'
import { pageOf, viewIds, viewStart } from '@/data/binderPages'
import { hasShadowbox } from '@/data/shadowbox'

const TUNE_PAGES: TunePage[] = ['main', 'position', 'foil', 'graphics', 'tracking', 'about']

/**
 * Read URL search params to override the initial set/card selection:
 * `?set=…&card=…`, `view=single` for that card alone, and for the binder
 * `view=binder&page=<n>` (1-based).
 * `tune=<page>` is a one-shot deep link to a Tune page (never written back).
 */
export function readUrlParams(search = window.location.search) {
  const params = new URLSearchParams(search)
  const set = params.get('set')
  const card = params.get('card')
  const page = Number.parseInt(params.get('page') ?? '', 10)
  const tune = params.get('tune')
  return {
    setId: set && SET_REGISTRY.some((s) => s.id === set) ? set : null,
    cardId: card ?? null,
    view: (['binder', 'single'] as const).find((v) => v === params.get('view')) ?? null,
    /** 0-based; null when absent or not a positive number. */
    page: Number.isFinite(page) && page >= 1 ? page - 1 : null,
    shadowbox: params.get('shadowbox') === '1',
    tune: TUNE_PAGES.includes(tune as TunePage) ? (tune as TunePage) : null,
  }
}

/**
 * The address bar for what's shown: always the set; in the binder its page
 * (1-based) and the card only while one is inspected; elsewhere the card.
 */
export function writeUrlParams(
  url: URL,
  state: {
    setId: string
    cardId: string
    mode: CardDisplayMode
    page: number
    inspected: string | null
    shadowbox?: boolean
  },
): URL {
  const p = url.searchParams
  p.set('set', state.setId)
  if (state.shadowbox) p.set('shadowbox', '1')
  else p.delete('shadowbox')
  if (state.mode === 'binder') {
    p.set('view', 'binder')
    p.set('page', String(state.page + 1))
    if (state.inspected) p.set('card', state.inspected)
    else p.delete('card')
  } else {
    p.delete('view')
    p.delete('page')
    p.set('card', state.cardId)
  }
  return url
}

export const useAppStore = defineStore('app', () => {
  // --- Config (reactive, slider-bound) ---
  const config = reactive<AppConfig>({
    ...DEFAULT_CONFIG,
    dof: { ...DEFAULT_CONFIG.dof },
    bloom: { ...DEFAULT_CONFIG.bloom },
    toneMapping: { ...DEFAULT_CONFIG.toneMapping },
    shaders: Object.fromEntries(
      Object.entries(DEFAULT_CONFIG.shaders).map(([k, v]) => [k, { ...v }]),
    ) as ShaderConfigs,
  })

  // --- Card transform ---
  const cardTransform = reactive<CardTransform>({ ...DEFAULT_CARD })

  // --- Eye position ---
  const eyePos = reactive<EyePosition>({ x: 0, y: 0, z: 1 })
  const targetEye = reactive<EyePosition>({ x: 0, y: 0, z: 1 })

  // --- Mobile detection ---
  const isMobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches)

  // --- URL param overrides ---
  const urlParams = readUrlParams()

  // --- Scene state ---
  const sceneMode = ref<SceneMode>('cards')
  const renderMode = ref<RenderMode>('solid')
  const currentCardId = ref(urlParams.cardId ?? STARTUP_CARD_ID)
  const cardDisplayMode = ref<CardDisplayMode>(
    urlParams.view ?? (isMobile || urlParams.shadowbox ? 'single' : 'fan'),
  )
  /** First page of the binder view (spread-aligned on desktop), 0-based. */
  const binderPage = ref(urlParams.page ?? 0)
  /**
   * A card the binder should open and inspect once the catalog is in (a deep
   * link or a search result); useThreeScene takes it.
   */
  const binderOpenCardId = ref<string | null>(
    urlParams.view === 'binder' ? urlParams.cardId : null,
  )
  const sceneSeed = ref(Date.now())

  // --- Fan state ---
  const hoveredFanCard = ref<number | null>(null)
  /** Fan card being inspected (zooming in or held at centre); written by FanAnimator. */
  const inspectedCardId = ref<string | null>(null)

  // --- Set state ---
  const currentSetId = ref(urlParams.setId ?? SET_REGISTRY[0]!.id)
  const setLoading = ref(false)

  /** The set's showiest cards; the slideshow plays these unless it's set to every card. */
  const highlightIds = computed(() =>
    pickHighlights(currentSetId.value, CARD_CATALOG.value).map((c) => c.id),
  )
  const slideshowHighlights = ref(true)
  /** Dust drifting in the box (Tune → Graphics). */
  const dustMotes = ref(true)

  // --- Input mode ---
  const inputMode = ref<InputMode>('pointer')

  // --- UI state ---
  /** Which page of the Tune drawer is showing; null when the drawer is closed. */
  const tunePage = ref<TunePage | null>(isMobile ? null : urlParams.tune)
  /** The camera preview and eye-position readout show while tracking is being fine-tuned. */
  const isPanelOpen = computed(() => tunePage.value === 'tracking')
  const isTrackingActive = ref(false)
  const isSlideshowActive = ref(false)
  const isDimmed = ref(false)
  const isIdleFloatActive = ref(true)
  /** Shadowbox wanted: cards that have one show their layers in the single view. */
  const shadowboxOn = ref(urlParams.shadowbox)
  const isPerfOverlayOpen = ref(false)
  const statusText = ref('Waiting for camera')
  /** Whether the non-blocking head-tracking / motion prompt card is shown. */
  const showInstructions = ref(readTrackingPref() === null)
  /** True while the camera or motion permission request is in flight. */
  const isTrackingStarting = ref(false)
  /** Why the last attempt to start head tracking or motion failed, if it did. */
  const trackingError = ref<TrackingError | null>(null)
  /** The set picker: every set's pack standing in the box (BoosterPackModal holds its buttons). */
  const showBoosterModal = ref(false)
  /** The picker's pack under the pointer or keyboard focus, which lifts; on a phone, the one in the middle. */
  const packPickerFocus = ref<string | null>(null)

  // --- Toast notifications ---
  let toastIdCounter = 0
  const toasts = ref<{ id: number; message: string }[]>([])

  function addToast(message: string) {
    const id = ++toastIdCounter
    toasts.value.push({ id, message })
    setTimeout(() => removeToast(id), 5000)
  }

  function removeToast(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  // --- Pack opening animation state ---
  /**
   * Opening a pack: `opening` while the chosen pack comes forward and tears
   * open in the box (PackAnimator), `waiting-load` while the open pack waits
   * for its set, `cascade` while the cards are dealt out of it.
   */
  const packOpeningPhase = ref<'idle' | 'opening' | 'waiting-load' | 'cascade'>('idle')

  // --- Viewport dimensions (updated on resize) ---
  const viewportWidth = ref(window.innerWidth)
  const viewportHeight = ref(window.innerHeight)

  // --- Derived dimensions (computed) ---
  const dimensions = computed<DerivedDimensions>(() => {
    const viewportAspect = viewportWidth.value / viewportHeight.value
    const screenH = config.screenHeightCm * config.worldScale
    const screenW = screenH * viewportAspect
    const boxD = screenH * config.boxDepthRatio
    const eyeDefaultZ = config.viewingDistanceCm * config.worldScale
    return { screenW, screenH, boxD, eyeDefaultZ }
  })

  // --- Single-card size (responsive to viewport aspect ratio) ---
  const singleCardSize = computed(() => {
    const aspect = viewportWidth.value / viewportHeight.value
    const cardAspect = 733 / 1024 // width / height — mirrors CARD_ASPECT in buildCard.ts
    // Cap so card width doesn't exceed 90% of screen width
    const maxByWidth = (aspect / cardAspect) * 0.9
    return Math.min(0.85, maxByWidth)
  })

  /**
   * Previous, next and the dock stand in the box as objects (buildControls):
   * the single view on a wide desktop window in solid mode, with Tune closed.
   * Everywhere else they are plain HTML. Wide means the arrows have room beside the card.
   */
  const sceneControls = computed(
    () =>
      !isMobile &&
      sceneMode.value === 'cards' &&
      renderMode.value === 'solid' &&
      cardDisplayMode.value === 'single' &&
      tunePage.value === null &&
      !showBoosterModal.value &&
      viewportWidth.value > 768 &&
      viewportWidth.value / viewportHeight.value >= 13 / 10,
  )

  /** The set picker shows one pack at a time, swiped, on a phone or in a narrow or portrait window. */
  const packPickerSingle = computed(
    () => isMobile || viewportWidth.value <= 768 || viewportWidth.value < viewportHeight.value,
  )

  // --- Stack card IDs (5 random cards from catalog, seeded by sceneSeed) ---
  const STACK_COUNT = 5
  const stackCardIds = computed(() => {
    const catalog = CARD_CATALOG.value
    if (catalog.length === 0) return []
    const count = Math.min(STACK_COUNT, catalog.length)
    const rng = mulberry32(sceneSeed.value ^ 0xbeef) // different seed offset from fan
    const indices = catalog.map((_, i) => i)
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[indices[i], indices[j]] = [indices[j]!, indices[i]!]
    }
    return indices.slice(0, count).map((i) => catalog[i]!.id)
  })

  // --- Fan card IDs (7 random cards from catalog, seeded by sceneSeed) ---
  // Picks one card per unique holoType first, then fills remaining slots randomly.
  // Duplicates are only allowed when the set has fewer than FAN_COUNT distinct shader types.
  const FAN_COUNT = 7
  const fanCardIds = computed(() => {
    const catalog = CARD_CATALOG.value
    if (catalog.length === 0) return []
    const count = Math.min(FAN_COUNT, catalog.length)
    const rng = mulberry32(sceneSeed.value)

    // Group indices by holoType
    const byType = new Map<string, number[]>()
    for (let i = 0; i < catalog.length; i++) {
      const ht = catalog[i]!.holoType
      let arr = byType.get(ht)
      if (!arr) {
        arr = []
        byType.set(ht, arr)
      }
      arr.push(i)
    }

    // Shuffle each group internally
    for (const arr of byType.values()) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
      }
    }

    // Shuffle the type keys to randomize which types are picked
    const types = [...byType.keys()]
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[types[i], types[j]] = [types[j]!, types[i]!]
    }

    // Pick one card per type until we have enough or exhaust types
    const picked = new Set<number>()
    const result: number[] = []
    for (const t of types) {
      if (result.length >= count) break
      const arr = byType.get(t)!
      const idx = arr.find((i) => !picked.has(i))
      if (idx !== undefined) {
        result.push(idx)
        picked.add(idx)
      }
    }

    // Fill remaining slots from unused cards (duplicates allowed now)
    if (result.length < count) {
      const remaining = catalog.map((_, i) => i).filter((i) => !picked.has(i))
      for (let i = remaining.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[remaining[i], remaining[j]] = [remaining[j]!, remaining[i]!]
      }
      for (const idx of remaining) {
        if (result.length >= count) break
        result.push(idx)
      }
    }

    return result.map((i) => catalog[i]!.id)
  })

  // --- Display card IDs (single = just center, fan = 7-card hand, stack = 5-card pile) ---
  const displayCardIds = computed(() => {
    const catalog = CARD_CATALOG.value
    if (catalog.length === 0) return []

    if (cardDisplayMode.value === 'fan') {
      return fanCardIds.value
    }

    if (cardDisplayMode.value === 'stack') {
      return stackCardIds.value
    }

    // Binder — the visible page or spread (neighbours preload as thumbnails)
    if (cardDisplayMode.value === 'binder') {
      return viewIds(
        catalog.map((c) => c.id),
        binderPage.value,
        isMobile,
      )
    }

    // Single mode — just the current card
    const idx = catalog.findIndex((c) => c.id === currentCardId.value)
    const validIdx = idx >= 0 ? idx : 0
    return [catalog[validIdx]!.id]
  })

  /** The single view's card has shadowbox layers (the dock offers the toggle). */
  const canShadowbox = computed(
    () =>
      cardDisplayMode.value === 'single' &&
      displayCardIds.value.length === 1 &&
      hasShadowbox(currentSetId.value, displayCardIds.value[0]!),
  )
  /** The card shows as a shadowbox. */
  const shadowboxShown = computed(() => canShadowbox.value && shadowboxOn.value)


  // --- Rebuild trigger (incremented to signal watchers) ---
  const rebuildCounter = ref(0)

  function triggerRebuild() {
    rebuildCounter.value++
  }

  function updateViewport(w: number, h: number) {
    viewportWidth.value = w
    viewportHeight.value = h
  }

  function resetDefaults() {
    const { shaders, dof, bloom, toneMapping, ...sceneDefaults } = DEFAULT_CONFIG
    Object.assign(config, sceneDefaults)
    Object.assign(config.dof, dof)
    Object.assign(config.bloom, bloom)
    Object.assign(config.toneMapping, toneMapping)
    for (const key of Object.keys(shaders) as (keyof ShaderConfigs)[]) {
      Object.assign(config.shaders[key], shaders[key])
    }
    Object.assign(cardTransform, {
      x: CARD_DEFAULTS.x,
      y: CARD_DEFAULTS.y,
      z: CARD_DEFAULTS.z,
      rotY: CARD_DEFAULTS.rotY,
    })
    config.holoIntensity = CARD_DEFAULTS.holoIntensity / 100
    config.cardSpinSpeed = CARD_DEFAULTS.cardSpinSpeed
    const catalog = CARD_CATALOG.value
    currentCardId.value = catalog.length > 0 ? catalog[0]!.id : STARTUP_CARD_ID
  }

  /** Card stepping lives in the scene (animations) — set by useThreeScene. */
  let sceneActions: { stepCard: (dir: number) => void } | null = null
  function registerSceneActions(actions: NonNullable<typeof sceneActions>) {
    sceneActions = actions
  }
  /** Previous (-1) or next (1) card, whatever the view. */
  function stepCard(dir: number) {
    sceneActions?.stepCard(dir)
  }

  /** Callback for clearing card texture cache — set by useCardLoader. */
  let clearCacheFn: (() => void) | null = null
  function registerCacheClear(fn: () => void) {
    clearCacheFn = fn
  }

  /** Internal set-loading logic shared by switchSet and openPack. */
  async function switchSetInternal(setId: string) {
    setLoading.value = true
    try {
      clearCacheFn?.()
      // Another set's binder opens at its first page
      if (setId !== currentSetId.value) binderPage.value = 0
      currentSetId.value = setId
      const catalog = await loadSetCatalog(setId)
      const keepCurrent = catalog.some((c) => c.id === currentCardId.value)
      if (!keepCurrent) {
        currentCardId.value = catalog.length > 0 ? catalog[0]!.id : STARTUP_CARD_ID
      }
      CARD_CATALOG.value = catalog
    } finally {
      setLoading.value = false
    }
  }

  async function switchSet(setId: string) {
    if (setId === currentSetId.value && CARD_CATALOG.value.length > 0) return
    await switchSetInternal(setId)
  }

  /** Open the set's pack in the picker and load the set meanwhile. */
  function openPack(setId: string) {
    if (packOpeningPhase.value !== 'idle') return
    packOpeningPhase.value = 'opening'
    packPickerFocus.value = setId
    isSlideshowActive.value = false

    // Stack mode on mobile, fan mode on desktop; refresh seed for new random cards
    cardDisplayMode.value = isMobile ? 'stack' : 'fan'
    sceneSeed.value = Date.now()

    // Start set loading in parallel (skip network if same set)
    // switchSetInternal manages setLoading ref — packOpened checks it
    if (setId !== currentSetId.value || CARD_CATALOG.value.length === 0) {
      switchSetInternal(setId)
    }
  }

  /** The pack is open (PackAnimator): deal the cards, or wait for the set. */
  function packOpened() {
    if (packOpeningPhase.value !== 'opening') return
    if (!setLoading.value) {
      // Load already finished — go straight to cascade
      packOpeningPhase.value = 'cascade'
      showBoosterModal.value = false
    } else {
      // Still loading — wait
      packOpeningPhase.value = 'waiting-load'
    }
  }

  // When load finishes during waiting-load, transition to cascade
  watch(
    () => setLoading.value,
    (loading) => {
      if (!loading && packOpeningPhase.value === 'waiting-load') {
        packOpeningPhase.value = 'cascade'
        showBoosterModal.value = false
      }
    },
  )

  function randomizeSeed() {
    sceneSeed.value = Date.now()
  }

  function toggleRenderMode() {
    renderMode.value = renderMode.value === 'xray' ? 'solid' : 'xray'
  }

  function toggleTune() {
    tunePage.value = tunePage.value ? null : 'main'
  }

  function toggleSlideshow() {
    isSlideshowActive.value = !isSlideshowActive.value
  }

  function toggleShadowbox() {
    shadowboxOn.value = !shadowboxOn.value
  }

  function toggleDimLights() {
    isDimmed.value = !isDimmed.value
  }

  function togglePerfOverlay() {
    isPerfOverlayOpen.value = !isPerfOverlayOpen.value
  }

  function toggleBoosterModal() {
    // A pack being opened finishes first
    if (packOpeningPhase.value !== 'idle') return
    showBoosterModal.value = !showBoosterModal.value
    // The picker fills the window; Tune would cover its bar
    if (showBoosterModal.value) tunePage.value = null
    packPickerFocus.value = showBoosterModal.value ? currentSetId.value : null
  }

  function setSceneMode(mode: SceneMode) {
    sceneMode.value = mode
  }

  function setHoveredFanCard(index: number | null) {
    hoveredFanCard.value = index
  }

  function selectFanCard(fanIndex: number) {
    const ids = fanCardIds.value
    if (fanIndex >= 0 && fanIndex < ids.length) {
      currentCardId.value = ids[fanIndex]!
      cardDisplayMode.value = 'single'
    }
  }

  /**
   * Show one card from any set (a search result): in single view, or in the
   * binder, open at the card's page with the card taken out.
   */
  async function goToCard(setId: string, cardId: string) {
    await switchSet(setId)
    currentCardId.value = cardId
    if (cardDisplayMode.value === 'binder') {
      openBinderAt(cardId)
    } else {
      cardDisplayMode.value = 'single'
    }
  }

  /** Turn the binder to the page holding `cardId` and ask the scene to inspect it. */
  function openBinderAt(cardId: string) {
    const ids = CARD_CATALOG.value.map((c) => c.id)
    const page = pageOf(ids, cardId)
    if (page >= 0) binderPage.value = viewStart(page, ids.length, isMobile)
    binderOpenCardId.value = cardId
  }

  // --- Persistence & address bar ---
  let persistenceEnabled = false
  let saveTimer: ReturnType<typeof setTimeout> | null = null

  function snapshot(): PersistedState {
    return {
      config,
      cardTransform,
      renderMode: renderMode.value,
      isDimmed: isDimmed.value,
      isIdleFloatActive: isIdleFloatActive.value,
      slideshowHighlights: slideshowHighlights.value,
      dustMotes: dustMotes.value,
      cardDisplayMode: cardDisplayMode.value,
      binderPage: binderPage.value,
      setId: currentSetId.value,
      cardId: currentCardId.value,
    }
  }

  function saveNow() {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    savePersistedState(snapshot())
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveNow, 300)
  }

  function restore(saved: PersistedState) {
    mergeKnown(config, saved.config)
    mergeKnown(cardTransform, saved.cardTransform)
    if (saved.renderMode === 'xray' || saved.renderMode === 'solid') {
      renderMode.value = saved.renderMode
    }
    if (typeof saved.isDimmed === 'boolean') isDimmed.value = saved.isDimmed
    if (typeof saved.isIdleFloatActive === 'boolean') {
      isIdleFloatActive.value = saved.isIdleFloatActive
    }
    if (typeof saved.dustMotes === 'boolean') dustMotes.value = saved.dustMotes
    if (typeof saved.slideshowHighlights === 'boolean') {
      slideshowHighlights.value = saved.slideshowHighlights
    }
    // Mobile starts in single unless it was left in the binder; desktop comes back
    // in the view it was left in (a 'carousel' saved by an older build falls back
    // to the default). A shared link's view wins (a shadowbox link opens the single
    // view); a plain card link (?set=…&card=…) opened by someone left in the binder
    // opens the card's page and takes it out.
    if (!urlParams.view && !urlParams.shadowbox) {
      if (saved.cardDisplayMode === 'binder') {
        cardDisplayMode.value = 'binder'
        if (urlParams.cardId) binderOpenCardId.value = urlParams.cardId
      } else if (
        !isMobile &&
        (saved.cardDisplayMode === 'fan' || saved.cardDisplayMode === 'single')
      ) {
        cardDisplayMode.value = saved.cardDisplayMode
      }
    }
    if (
      urlParams.page === null &&
      (!urlParams.setId || urlParams.setId === saved.setId) &&
      typeof saved.binderPage === 'number' &&
      saved.binderPage >= 0
    ) {
      binderPage.value = Math.floor(saved.binderPage)
    }
    // A shared link (?set=…&card=…) wins over the saved position
    if (
      !urlParams.setId &&
      typeof saved.setId === 'string' &&
      SET_REGISTRY.some((s) => s.id === saved.setId)
    ) {
      currentSetId.value = saved.setId
    }
    if (
      !urlParams.cardId &&
      typeof saved.cardId === 'string' &&
      saved.setId === currentSetId.value
    ) {
      currentCardId.value = saved.cardId
    }
  }

  function urlState() {
    return {
      setId: currentSetId.value,
      cardId: currentCardId.value,
      mode: cardDisplayMode.value,
      page: binderPage.value,
      inspected: inspectedCardId.value,
      shadowbox: shadowboxShown.value,
    }
  }

  /** Keep ?set=…&card=… (or the binder's view and page) in the address bar in step with what's shown. */
  function syncUrl() {
    const url = writeUrlParams(new URL(window.location.href), urlState())
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, '', url)
    }
  }

  /**
   * Restore saved settings and start saving changes. Called once from App
   * before the scene initialises, so unit tests that create the store
   * directly never read or write localStorage.
   */
  function enablePersistence() {
    if (persistenceEnabled) return
    persistenceEnabled = true
    const saved = loadPersistedState()
    if (saved) restore(saved)
    watch(snapshot, scheduleSave, { deep: true })
    watch([currentSetId, currentCardId, cardDisplayMode, binderPage, inspectedCardId, shadowboxShown], syncUrl, {
      immediate: true,
    })
    window.addEventListener('pagehide', saveNow)
  }

  /** Build a shareable URL for the current card/set. */
  function shareUrl() {
    const url = new URL(window.location.origin + window.location.pathname)
    return writeUrlParams(url, urlState()).toString()
  }

  return {
    config,
    cardTransform,
    eyePos,
    targetEye,
    isMobile,
    sceneMode,
    renderMode,
    currentCardId,
    cardDisplayMode,
    binderPage,
    binderOpenCardId,
    openBinderAt,
    hoveredFanCard,
    inspectedCardId,
    fanCardIds,
    stackCardIds,
    sceneSeed,
    inputMode,
    currentSetId,
    setLoading,
    tunePage,
    isPanelOpen,
    isTrackingActive,
    isSlideshowActive,
    slideshowHighlights,
    dustMotes,
    highlightIds,
    isDimmed,
    isIdleFloatActive,
    shadowboxOn,
    canShadowbox,
    shadowboxShown,
    isPerfOverlayOpen,
    statusText,
    showInstructions,
    isTrackingStarting,
    trackingError,
    showBoosterModal,
    packPickerFocus,
    toasts,
    addToast,
    removeToast,
    packOpeningPhase,
    viewportWidth,
    viewportHeight,
    dimensions,
    singleCardSize,
    sceneControls,
    packPickerSingle,
    displayCardIds,
    rebuildCounter,
    triggerRebuild,
    updateViewport,
    resetDefaults,
    registerCacheClear,
    registerSceneActions,
    stepCard,
    goToCard,
    switchSet,
    openPack,
    packOpened,
    randomizeSeed,
    toggleRenderMode,
    toggleTune,
    toggleSlideshow,
    toggleShadowbox,
    toggleDimLights,
    togglePerfOverlay,
    toggleBoosterModal,
    setSceneMode,
    setHoveredFanCard,
    selectFanCard,
    shareUrl,
    enablePersistence,
  }
})
