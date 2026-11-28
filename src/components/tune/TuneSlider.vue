<script setup lang="ts">
import { useId } from 'vue'

// A labelled range input: the label is tied to the slider, the value sits beside it.

const props = defineProps<{
  label: string
  modelValue: number
  min: number
  max: number
  step: number
  /** Text for the value; defaults to the number itself. */
  display?: string
}>()

defineEmits<{ 'update:modelValue': [value: number] }>()

const id = useId()

function plain(v: number): string {
  return v % 1 === 0 ? String(v) : v.toFixed(2)
}
</script>

<template>
  <div class="tune-slider">
    <div class="tune-slider-head">
      <label :for="id">{{ label }}</label>
      <span>{{ props.display ?? plain(modelValue) }}</span>
    </div>
    <input
      :id="id"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :aria-valuetext="props.display"
      @input="$emit('update:modelValue', parseFloat(($event.target as HTMLInputElement).value))"
    />
  </div>
</template>
