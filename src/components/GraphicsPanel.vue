<script setup lang="ts">
// The "Graphics and performance" page of the Tune drawer.
import { useAppStore } from '@/stores/app'
import type { ToneMappingAlgorithm } from '@/types'
import TuneSlider from '@/components/tune/TuneSlider.vue'

const store = useAppStore()

// Third-stop f-stop sequence matching Fujifilm aperture rings
const F_STOPS = [
  1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16,
]

function fStopToIndex(f: number): number {
  let best = 0
  let bestDist = Math.abs(F_STOPS[0]! - f)
  for (let i = 1; i < F_STOPS.length; i++) {
    const d = Math.abs(F_STOPS[i]! - f)
    if (d < bestDist) {
      best = i
      bestDist = d
    }
  }
  return best
}

const toneMappingOptions: { value: ToneMappingAlgorithm; label: string }[] = [
  { value: 'aces', label: 'ACES Filmic' },
  { value: 'agx', label: 'AgX' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'none', label: 'None' },
]
</script>

<template>
  <section class="tune-section">
    <h3>Tone mapping</h3>
    <label class="tune-row">
      <span>Algorithm</span>
      <select v-model="store.config.toneMapping.algorithm" class="tune-select">
        <option v-for="opt in toneMappingOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }}
        </option>
      </select>
    </label>
    <TuneSlider
      v-model="store.config.toneMapping.exposure"
      label="Exposure"
      :min="-3"
      :max="3"
      :step="0.1"
      :display="`${store.config.toneMapping.exposure >= 0 ? '+' : ''}${store.config.toneMapping.exposure.toFixed(1)} EV`"
    />
  </section>

  <section class="tune-section">
    <h3>Depth of field</h3>
    <label class="tune-row">
      <span>Blur the background in single view</span>
      <input v-model="store.config.dof.enabled" type="checkbox" role="switch" class="tune-switch" />
    </label>
    <template v-if="store.config.dof.enabled">
      <TuneSlider
        label="Aperture"
        :model-value="fStopToIndex(store.config.dof.fStop)"
        :min="0"
        :max="F_STOPS.length - 1"
        :step="1"
        :display="`f/${store.config.dof.fStop}`"
        @update:model-value="store.config.dof.fStop = F_STOPS[$event]!"
      />
      <TuneSlider
        v-model="store.config.dof.maxBlur"
        label="Max blur"
        :min="0"
        :max="0.02"
        :step="0.001"
        :display="store.config.dof.maxBlur.toFixed(3)"
      />
      <TuneSlider
        v-model="store.config.dof.focusOffset"
        label="Focus offset"
        :min="-30"
        :max="30"
        :step="0.5"
      />
    </template>
  </section>

  <section class="tune-section">
    <h3>Bloom</h3>
    <label class="tune-row">
      <span>Glow around bright areas</span>
      <input
        v-model="store.config.bloom.enabled"
        type="checkbox"
        role="switch"
        class="tune-switch"
      />
    </label>
    <template v-if="store.config.bloom.enabled">
      <TuneSlider
        v-model="store.config.bloom.strength"
        label="Strength"
        :min="0"
        :max="3"
        :step="0.05"
      />
      <TuneSlider
        v-model="store.config.bloom.radius"
        label="Radius"
        :min="0"
        :max="1"
        :step="0.05"
      />
      <TuneSlider
        v-model="store.config.bloom.threshold"
        label="Threshold"
        :min="0"
        :max="1"
        :step="0.01"
      />
    </template>
  </section>

  <section class="tune-section">
    <h3>Air</h3>
    <label class="tune-row">
      <span>Dust drifting in the light</span>
      <input v-model="store.dustMotes" type="checkbox" role="switch" class="tune-switch" />
    </label>
  </section>

  <section class="tune-section">
    <h3>Performance</h3>
    <label class="tune-row">
      <span>Show frame rate and timings</span>
      <input v-model="store.isPerfOverlayOpen" type="checkbox" role="switch" class="tune-switch" />
    </label>
  </section>
</template>
