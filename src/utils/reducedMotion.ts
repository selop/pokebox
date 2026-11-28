import { ref } from 'vue'

const query =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null

/** Follows the system "reduce motion" setting, live. */
export const prefersReducedMotion = ref(query?.matches ?? false)

query?.addEventListener('change', (e) => (prefersReducedMotion.value = e.matches))
