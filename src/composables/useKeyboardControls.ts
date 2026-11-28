import { onBeforeUnmount, onMounted } from 'vue'
import { useAppStore } from '@/stores/app'

export function useKeyboardControls() {
  const store = useAppStore()

  function onKeyDown(e: KeyboardEvent) {
    // Typing in the search box must not move the eye
    if ((e.target as HTMLElement).tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return
    const dims = store.dimensions
    const step = dims.screenH * 0.08

    // Arrow keys belong to the cards now; the eye is on A/D, W/S and Q/E (depth)
    switch (e.key.toLowerCase()) {
      case 'a':
        store.targetEye.x -= step
        break
      case 'd':
        store.targetEye.x += step
        break
      case 'w':
        store.targetEye.y += step
        break
      case 's':
        store.targetEye.y -= step
        break
      case 'q':
        store.targetEye.z -= step
        break
      case 'e':
        store.targetEye.z += step
        break
      case 'p':
        store.togglePerfOverlay()
        break
      default:
        return
    }

    if (store.targetEye.z < store.config.nearPlane + 1) {
      store.targetEye.z = store.config.nearPlane + 1
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', onKeyDown)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeyDown)
  })
}
