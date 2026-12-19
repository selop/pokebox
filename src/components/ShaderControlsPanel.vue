<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { CARD_CATALOG } from '@/data/cardCatalog'
import { DEFAULT_CONFIG } from '@/data/defaults'
import type { ShaderConfigs } from '@/types'
import TuneSlider from '@/components/tune/TuneSlider.vue'

// The "Foil shader" page of the Tune drawer: every slider of one foil's shader.
// It opens on the foil of the card in front; the picker reaches the others.

const store = useAppStore()
const copied = ref(false)

type ShaderKey = keyof ShaderConfigs

type SliderDef = {
  label: string
  prop: string
  min: number
  max: number
  step: number
  suffix?: '°' | '%'
}

type SectionItem = SliderDef | { subsection: string }

function isSubsection(item: SectionItem): item is { subsection: string } {
  return 'subsection' in item
}

type ShaderSection = {
  id: string
  shaderKey: ShaderKey
  title: string
  icon: string
  items: SectionItem[]
}

function getShaderObj(section: ShaderSection): Record<string, number> {
  return store.config.shaders[section.shaderKey] as unknown as Record<string, number>
}

function displayValue(section: ShaderSection, slider: SliderDef): string {
  const v = getShaderObj(section)[slider.prop]!
  if (slider.suffix === '%') return `${Math.round(v * 100)}%`
  const formatted = v % 1 === 0 ? String(v) : v.toFixed(2)
  return slider.suffix ? `${formatted}${slider.suffix}` : formatted
}

const sections: ShaderSection[] = [
  {
    id: 'illustration-rare',
    shaderKey: 'illustrationRare',
    title: 'Illustration Rare',
    icon: '✨',
    items: [
      { label: 'Rainbow scale', prop: 'rainbowScale', min: 0.5, max: 5, step: 0.1 },
      { label: 'Bar angle', prop: 'barAngle', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Bar density', prop: 'barDensity', min: 0.5, max: 10, step: 0.1 },
      { subsection: 'Layer 1 Bars' },
      { label: 'Offset Y', prop: 'barOffsetBgYMult', min: -5, max: 5, step: 0.05 },
      { label: 'Width', prop: 'barWidth', min: 0.1, max: 10, step: 0.05 },
      { label: 'Intensity', prop: 'barIntensity', min: 0, max: 20, step: 0.05 },
      { label: 'Hue', prop: 'barHue', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Med sat', prop: 'barMediumSaturation', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Med light', prop: 'barMediumLightness', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Bright sat', prop: 'barBrightSaturation', min: 0, max: 1, step: 0.01, suffix: '%' },
      {
        label: 'Bright light',
        prop: 'barBrightLightness',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      { subsection: 'Layer 2 Bars' },
      { label: 'Density', prop: 'barDensity2', min: 0.5, max: 10, step: 0.1 },
      { label: 'Offset Y', prop: 'bar2OffsetBgYMult', min: -5, max: 5, step: 0.05 },
      { label: 'Width', prop: 'barWidth2', min: 0.1, max: 10, step: 0.05 },
      { label: 'Intensity', prop: 'barIntensity2', min: 0, max: 20, step: 0.05 },
      { label: 'Hue', prop: 'barHue2', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Med sat', prop: 'barMediumSaturation2', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Med light', prop: 'barMediumLightness2', min: 0, max: 1, step: 0.01, suffix: '%' },
      {
        label: 'Bright sat',
        prop: 'barBrightSaturation2',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      {
        label: 'Bright light',
        prop: 'barBrightLightness2',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      { subsection: 'Shine & Glare' },
      { label: 'Shine contrast', prop: 'shine1Contrast', min: 1, max: 5, step: 0.05 },
      { label: 'Shine saturate', prop: 'shine1Saturation', min: 0, max: 2, step: 0.05 },
      { label: 'Shine 2 opacity', prop: 'shine2Opacity', min: 0, max: 1, step: 0.05 },
      { label: 'Glare opacity', prop: 'glareOpacity', min: 0, max: 1, step: 0.05 },
    ],
  },
  {
    id: 'special-illustration-rare',
    shaderKey: 'specialIllustrationRare',
    title: 'Special IR',
    icon: '✦',
    items: [
      { subsection: 'Shine (Rainbow)' },
      { label: 'Angle', prop: 'shineAngle', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Frequency', prop: 'shineFrequency', min: 1, max: 30, step: 0.5 },
      { label: 'Brightness', prop: 'shineBrightness', min: 0, max: 3, step: 0.05 },
      { label: 'Contrast', prop: 'shineContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'shineSaturation', min: 0, max: 5, step: 0.05 },
      { subsection: 'Color Wash' },
      { label: 'Scale', prop: 'washScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Tilt sensitivity', prop: 'washTiltSensitivity', min: 0, max: 10, step: 0.1 },
      { label: 'Saturation', prop: 'washSaturation', min: 0, max: 5, step: 0.05 },
      { label: 'Contrast', prop: 'washContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Opacity', prop: 'washOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Glitter' },
      { label: 'Contrast', prop: 'glitterContrast', min: 0, max: 5, step: 0.1 },
      { label: 'Saturation', prop: 'glitterSaturation', min: 0, max: 5, step: 0.1 },
      { subsection: 'Tilt Sparkle (Vertical)' },
      { label: 'Scale', prop: 'tiltSparkleScale', min: 0.5, max: 20, step: 0.5 },
      { label: 'Intensity', prop: 'tiltSparkleIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Tilt sensitivity', prop: 'tiltSparkleTiltSensitivity', min: 0.05, max: 3, step: 0.05 },
      { subsection: 'Tilt Sparkle (Horizontal)' },
      { label: 'Scale', prop: 'tiltSparkle2Scale', min: 0.5, max: 20, step: 0.5 },
      { label: 'Intensity', prop: 'tiltSparkle2Intensity', min: 0, max: 2, step: 0.05 },
      { label: 'Tilt sensitivity', prop: 'tiltSparkle2TiltSensitivity', min: 0.05, max: 3, step: 0.05 },
      { subsection: 'Overall' },
      { label: 'Base brightness', prop: 'baseBrightness', min: 0, max: 2, step: 0.05 },
      { label: 'Base contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'tera-rainbow-rare',
    shaderKey: 'teraRainbowRare',
    title: 'Tera Rainbow',
    icon: '💠',
    items: [
      { subsection: 'Holo Shine' },
      { label: 'Holo opacity', prop: 'holoOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Rainbow scale', prop: 'rainbowScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Rainbow shift', prop: 'rainbowShift', min: 0, max: 10, step: 0.1 },
      { label: 'Mask threshold', prop: 'maskThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Metallic Sparkle' },
      { label: 'Intensity', prop: 'sparkleIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Radius', prop: 'sparkleRadius', min: 0.1, max: 3, step: 0.1 },
      { label: 'Contrast', prop: 'sparkleContrast', min: 0, max: 5, step: 0.1 },
      { label: 'Color shift', prop: 'sparkleColorShift', min: 0, max: 10, step: 0.1 },
      { subsection: 'Etch Sparkle (T/B)' },
      { label: 'Scale', prop: 'etchSparkleScale', min: 0.5, max: 10, step: 0.1 },
      { label: 'Intensity', prop: 'etchSparkleIntensity', min: 0, max: 2, step: 0.05 },
      {
        label: 'Tilt sensitivity',
        prop: 'etchSparkleTiltSensitivity',
        min: 0.0,
        max: 1.0,
        step: 0.01,
      },
      { label: 'Tex mix', prop: 'etchSparkleTexMix', min: 0, max: 1, step: 0.05 },
      { subsection: 'Etch Sparkle (L/R)' },
      { label: 'Scale', prop: 'etchSparkle2Scale', min: 0.5, max: 10, step: 0.1 },
      { label: 'Intensity', prop: 'etchSparkle2Intensity', min: 0, max: 2, step: 0.05 },
      {
        label: 'Tilt sensitivity',
        prop: 'etchSparkle2TiltSensitivity',
        min: 0,
        max: 1,
        step: 0.01,
      },
      { label: 'Tex mix', prop: 'etchSparkle2TexMix', min: 0, max: 1, step: 0.05 },
      { subsection: 'Base' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0, max: 3, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'baseSaturation', min: 0, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'tera-shiny-rare',
    shaderKey: 'teraShinyRare',
    title: 'Tera Shiny',
    icon: '✨',
    items: [
      { subsection: 'Holo Shine' },
      { label: 'Holo opacity', prop: 'holoOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Rainbow scale', prop: 'rainbowScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Rainbow shift', prop: 'rainbowShift', min: 0, max: 10, step: 0.1 },
      { label: 'Mask threshold', prop: 'maskThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Mosaic Effect' },
      { label: 'Cell size', prop: 'mosaicScale', min: 0.5, max: 50, step: 0.5 },
      { label: 'Intensity', prop: 'mosaicIntensity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Saturation', prop: 'mosaicSaturation', min: 0, max: 5, step: 0.05 },
      { label: 'Contrast', prop: 'mosaicContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Foil threshold', prop: 'mosaicFoilThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Metallic Sparkle' },
      { label: 'Intensity', prop: 'sparkleIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Radius', prop: 'sparkleRadius', min: 0.1, max: 3, step: 0.1 },
      { label: 'Contrast', prop: 'sparkleContrast', min: 0, max: 5, step: 0.1 },
      { label: 'Color shift', prop: 'sparkleColorShift', min: 0, max: 10, step: 0.1 },
      { subsection: 'Etch Sparkle (T/B)' },
      { label: 'Scale', prop: 'etchSparkleScale', min: 0.5, max: 10, step: 0.1 },
      { label: 'Intensity', prop: 'etchSparkleIntensity', min: 0, max: 2, step: 0.05 },
      {
        label: 'Tilt sensitivity',
        prop: 'etchSparkleTiltSensitivity',
        min: 0.0,
        max: 1.0,
        step: 0.01,
      },
      { label: 'Tex mix', prop: 'etchSparkleTexMix', min: 0, max: 1, step: 0.05 },
      { subsection: 'Etch Sparkle (L/R)' },
      { label: 'Scale', prop: 'etchSparkle2Scale', min: 0.5, max: 10, step: 0.1 },
      { label: 'Intensity', prop: 'etchSparkle2Intensity', min: 0, max: 2, step: 0.05 },
      {
        label: 'Tilt sensitivity',
        prop: 'etchSparkle2TiltSensitivity',
        min: 0,
        max: 1,
        step: 0.01,
      },
      { label: 'Tex mix', prop: 'etchSparkle2TexMix', min: 0, max: 1, step: 0.05 },
      { subsection: 'Base' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0, max: 3, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'baseSaturation', min: 0, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'ultra-rare',
    shaderKey: 'ultraRare',
    title: 'Ultra Rare',
    icon: '💎',
    items: [
      { label: 'Base brightness', prop: 'baseBrightness', min: 0, max: 3, step: 0.05 },
      { subsection: 'Shine Before' },
      { label: 'Brightness', prop: 'shineBrightness', min: 0, max: 1, step: 0.005 },
      { label: 'Contrast', prop: 'shineContrast', min: 0, max: 1, step: 0.005 },
      { label: 'Saturation', prop: 'shineSaturation', min: 0, max: 20, step: 0.1 },
      { subsection: 'Shine After' },
      { label: 'Brightness', prop: 'shineAfterBrightness', min: 0, max: 3, step: 0.05 },
      { label: 'Contrast', prop: 'shineAfterContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'shineAfterSaturation', min: 0, max: 3, step: 0.05 },
      { subsection: 'Shine Base' },
      { label: 'Brightness', prop: 'shineBaseBrightness', min: 0, max: 5, step: 0.05 },
      { label: 'Contrast', prop: 'shineBaseContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'shineBaseSaturation', min: 0, max: 5, step: 0.05 },
      { subsection: 'Glare' },
      { label: 'Glare contrast', prop: 'glareContrast', min: 0, max: 5, step: 0.05 },
      { label: 'Glare2 contrast', prop: 'glare2Contrast', min: 0, max: 3, step: 0.05 },
      { subsection: 'Gradients' },
      { label: 'Rotate delta', prop: 'rotateDelta', min: 0, max: 360, step: 0.5, suffix: '°' },
      { label: 'Angle1 mult', prop: 'angle1Mult', min: -5, max: 5, step: 0.05 },
      { label: 'Angle2 mult', prop: 'angle2Mult', min: -5, max: 5, step: 0.05 },
      { label: 'BgY mult 1', prop: 'bgYMult1', min: -5, max: 5, step: 0.05 },
      { label: 'BgY mult 2', prop: 'bgYMult2', min: -5, max: 5, step: 0.05 },
      { subsection: 'Diagonal Bars' },
      { label: 'Bar angle', prop: 'barAngle', min: 0, max: 360, step: 0.5, suffix: '°' },
      { label: 'Offset BgX mult', prop: 'barOffsetBgXMult', min: -5, max: 5, step: 0.05 },
      { label: 'Offset BgY mult', prop: 'barOffsetBgYMult', min: -5, max: 5, step: 0.05 },
      { label: 'Bar frequency', prop: 'barFrequency', min: 0.5, max: 20, step: 0.1 },
      { label: 'Intensity start 1', prop: 'barIntensityStart1', min: 0, max: 1, step: 0.01 },
      { label: 'Intensity end 1', prop: 'barIntensityEnd1', min: 0, max: 1, step: 0.01 },
      { label: 'Intensity start 2', prop: 'barIntensityStart2', min: 0, max: 1, step: 0.01 },
      { label: 'Intensity end 2', prop: 'barIntensityEnd2', min: 0, max: 1, step: 0.01 },
      { subsection: 'Metallic Sparkle' },
      { label: 'Intensity', prop: 'sparkleIntensity', min: 0, max: 3, step: 0.05 },
      { label: 'Radius', prop: 'sparkleRadius', min: 0.1, max: 1.5, step: 0.05 },
      { label: 'Contrast', prop: 'sparkleContrast', min: 0.5, max: 10, step: 0.1 },
      { label: 'Color shift', prop: 'sparkleColorShift', min: 0, max: 5, step: 0.1 },
    ],
  },
  {
    id: 'rainbow-rare',
    shaderKey: 'rainbowRare',
    title: 'Rainbow Rare',
    icon: '🌈',
    items: [
      { label: 'Base brightness', prop: 'baseBrightness', min: 0, max: 3, step: 0.05 },
      { subsection: 'Shine' },
      { label: 'Brightness', prop: 'shineBrightness', min: 0, max: 1, step: 0.005 },
      { label: 'Contrast', prop: 'shineContrast', min: 0, max: 1, step: 0.005 },
      { label: 'Saturation', prop: 'shineSaturation', min: 0, max: 20, step: 0.1 },
      { subsection: 'Shine Base' },
      { label: 'Brightness', prop: 'shineBaseBrightness', min: 0, max: 5, step: 0.05 },
      { label: 'Contrast', prop: 'shineBaseContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'shineBaseSaturation', min: 0, max: 5, step: 0.05 },
      { subsection: 'Glare' },
      { label: 'Glare contrast', prop: 'glareContrast', min: 0, max: 5, step: 0.05 },
      { label: 'Glare2 contrast', prop: 'glare2Contrast', min: 0, max: 3, step: 0.05 },
      { subsection: 'Metallic Sparkle' },
      { label: 'Intensity', prop: 'sparkleIntensity', min: 0, max: 3, step: 0.05 },
      { label: 'Radius', prop: 'sparkleRadius', min: 0.1, max: 1.5, step: 0.05 },
      { label: 'Contrast', prop: 'sparkleContrast', min: 0.5, max: 10, step: 0.1 },
      { label: 'Color shift', prop: 'sparkleColorShift', min: 0, max: 5, step: 0.1 },
    ],
  },
  {
    id: 'master-ball',
    shaderKey: 'masterBall',
    title: 'Master Ball',
    icon: '🔮',
    items: [
      { subsection: 'Rainbow' },
      { label: 'Scale', prop: 'rainbowScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Tilt shift', prop: 'rainbowShift', min: 0, max: 10, step: 0.1 },
      { label: 'Opacity', prop: 'rainbowOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Mosaic Effect' },
      { label: 'Cell size', prop: 'mosaicScale', min: 0.5, max: 20, step: 0.5 },
      { label: 'Intensity', prop: 'mosaicIntensity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Saturation', prop: 'mosaicSaturation', min: 0, max: 5, step: 0.05 },
      { label: 'Contrast', prop: 'mosaicContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Foil threshold', prop: 'mosaicFoilThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Etch' },
      { label: 'Opacity', prop: 'etchOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Contrast', prop: 'etchContrast', min: 0.1, max: 5, step: 0.1 },
      { label: 'Stamp', prop: 'etchStampOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      {
        label: 'Stamp holo',
        prop: 'etchStampHoloOpacity',
        min: 0,
        max: 1,
        step: 0.05,
        suffix: '%',
      },
      { label: 'Stamp holo scale', prop: 'etchStampHoloScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Stamp mask threshold', prop: 'etchStampMaskThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Sparkle (T/B)' },
      { label: 'Scale', prop: 'sparkleScale', min: 0.5, max: 5.0, step: 0.05 },
      { label: 'Intensity', prop: 'sparkleIntensity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Tilt sensitivity', prop: 'sparkleTiltSensitivity', min: 0, max: 0.5, step: 0.01 },
      { label: 'Tex mix', prop: 'sparkleTexMix', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Sparkle 2 (L/R)' },
      { label: 'Scale', prop: 'sparkle2Scale', min: 0.5, max: 5.0, step: 0.05 },
      { label: 'Intensity', prop: 'sparkle2Intensity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Tilt sensitivity', prop: 'sparkle2TiltSensitivity', min: 0, max: 0.5, step: 0.01 },
      { label: 'Tex mix', prop: 'sparkle2TexMix', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Glare' },
      { label: 'Opacity', prop: 'glareOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Contrast', prop: 'glareContrast', min: 0, max: 5, step: 0.05 },
      { label: 'Saturation', prop: 'glareSaturation', min: 0, max: 3, step: 0.05 },
      { subsection: 'Overall' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0.5, max: 2, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0.5, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'shiny-rare',
    shaderKey: 'shinyRare',
    title: 'Shiny Rare',
    icon: '🌟',
    items: [
      { subsection: 'Rainbow' },
      { label: 'Scale', prop: 'rainbowScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Tilt shift', prop: 'rainbowShift', min: 0, max: 10, step: 0.1 },
      { label: 'Opacity', prop: 'rainbowOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Metal Tilt' },
      { label: 'Intensity', prop: 'metalIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Mask threshold', prop: 'metalMaskThreshold', min: 0.5, max: 1, step: 0.01 },
      { label: 'Tilt sensitivity', prop: 'metalTiltSensitivity', min: 0, max: 10, step: 0.1 },
      { label: 'Tilt threshold', prop: 'metalTiltThreshold', min: 0, max: 1, step: 0.05 },
      { label: 'Brightness', prop: 'metalBrightness', min: 0, max: 3, step: 0.05 },
      { label: 'Noise scale', prop: 'metalNoiseScale', min: 0.5, max: 10, step: 0.1 },
      { label: 'Saturation', prop: 'metalSaturation', min: 0, max: 5, step: 0.1 },
      { subsection: 'Layer 1 Bars' },
      { label: 'Bar angle', prop: 'barAngle', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Density', prop: 'barDensity', min: 0.5, max: 10, step: 0.1 },
      { label: 'Offset Y', prop: 'barOffsetBgYMult', min: -5, max: 5, step: 0.05 },
      { label: 'Width', prop: 'barWidth', min: 0.1, max: 10, step: 0.05 },
      { label: 'Intensity', prop: 'barIntensity', min: 0, max: 20, step: 0.05 },
      { label: 'Hue', prop: 'barHue', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Med sat', prop: 'barMediumSaturation', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Med light', prop: 'barMediumLightness', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Bright sat', prop: 'barBrightSaturation', min: 0, max: 1, step: 0.01, suffix: '%' },
      {
        label: 'Bright light',
        prop: 'barBrightLightness',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      { subsection: 'Layer 2 Bars' },
      { label: 'Density', prop: 'barDensity2', min: 0.5, max: 10, step: 0.1 },
      { label: 'Offset Y', prop: 'bar2OffsetBgYMult', min: -5, max: 5, step: 0.05 },
      { label: 'Width', prop: 'barWidth2', min: 0.1, max: 10, step: 0.05 },
      { label: 'Intensity', prop: 'barIntensity2', min: 0, max: 20, step: 0.05 },
      { label: 'Hue', prop: 'barHue2', min: 0, max: 360, step: 1, suffix: '°' },
      { label: 'Med sat', prop: 'barMediumSaturation2', min: 0, max: 1, step: 0.01, suffix: '%' },
      { label: 'Med light', prop: 'barMediumLightness2', min: 0, max: 1, step: 0.01, suffix: '%' },
      {
        label: 'Bright sat',
        prop: 'barBrightSaturation2',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      {
        label: 'Bright light',
        prop: 'barBrightLightness2',
        min: 0,
        max: 1,
        step: 0.01,
        suffix: '%',
      },
      { subsection: 'Shine & Glare' },
      { label: 'Shine contrast', prop: 'shine1Contrast', min: 1, max: 5, step: 0.05 },
      { label: 'Shine saturate', prop: 'shine1Saturation', min: 0, max: 2, step: 0.05 },
      { label: 'Shine 2 opacity', prop: 'shine2Opacity', min: 0, max: 1, step: 0.05 },
      { subsection: 'Etch' },
      { label: 'Opacity', prop: 'etchOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Contrast', prop: 'etchContrast', min: 0.1, max: 5, step: 0.1 },
      { label: 'Stamp', prop: 'etchStampOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      {
        label: 'Stamp holo',
        prop: 'etchStampHoloOpacity',
        min: 0,
        max: 1,
        step: 0.05,
        suffix: '%',
      },
      { label: 'Stamp holo scale', prop: 'etchStampHoloScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Stamp mask threshold', prop: 'etchStampMaskThreshold', min: 0, max: 1, step: 0.01 },
      { subsection: 'Glare' },
      { label: 'Opacity', prop: 'glareOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Contrast', prop: 'glareContrast', min: 0, max: 5, step: 0.05 },
      { label: 'Saturation', prop: 'glareSaturation', min: 0, max: 3, step: 0.05 },
      { subsection: 'Overall' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0.5, max: 2, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0.5, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'flatsilver-reverse',
    shaderKey: 'flatsilverReverse',
    title: 'Flat Silver Reverse',
    icon: '🪩',
    items: [
      { subsection: 'Rainbow' },
      { label: 'Scale', prop: 'rainbowScale', min: 0.1, max: 5, step: 0.1 },
      { label: 'Tilt shift', prop: 'rainbowShift', min: 0, max: 5, step: 0.1 },
      { label: 'Saturation', prop: 'rainbowSaturation', min: 0, max: 2, step: 0.05 },
      { label: 'Opacity', prop: 'rainbowOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Spotlight' },
      { label: 'Radius', prop: 'spotlightRadius', min: 0.1, max: 2, step: 0.05 },
      { label: 'Intensity', prop: 'spotlightIntensity', min: 0, max: 3, step: 0.05 },
      { subsection: 'Grain' },
      { label: 'Scale', prop: 'grainScale', min: 0.1, max: 2.0, step: 0.01 },
      { label: 'Intensity', prop: 'grainIntensity', min: 0, max: 1, step: 0.01 },
      { subsection: 'Overall' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0.5, max: 2, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
      { label: 'Saturation', prop: 'baseSaturation', min: 0, max: 3, step: 0.05 },
    ],
  },
  {
    id: 'gold-foil',
    shaderKey: 'goldFoil',
    title: 'Gold Foil',
    icon: '🥇',
    items: [
      { subsection: 'Gold' },
      { label: 'Metal', prop: 'goldDepth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Warmth', prop: 'goldWarmth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Ambient light', prop: 'ambient', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Etch' },
      { label: 'Groove depth', prop: 'etchDepth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Relief', prop: 'reliefStrength', min: 0, max: 20, step: 0.5 },
      { label: 'Relief shading', prop: 'reliefShading', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Highlight' },
      { label: 'Intensity', prop: 'specIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Radius', prop: 'specRadius', min: 0.1, max: 1.5, step: 0.05 },
      { label: 'Glint sharpness', prop: 'specSharpness', min: 1, max: 32, step: 1 },
      { subsection: 'Rainbow sheen' },
      { label: 'Scale', prop: 'rainbowScale', min: 0.1, max: 4, step: 0.05 },
      { label: 'Tilt shift', prop: 'rainbowShift', min: 0, max: 8, step: 0.1 },
      { label: 'Opacity', prop: 'rainbowOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Saturation', prop: 'rainbowSaturation', min: 0, max: 2, step: 0.05 },
      { subsection: 'Overall' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0.5, max: 2, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
    ],
  },  {
    id: 'gold-hyper-rare',
    shaderKey: 'goldHyperRare',
    title: 'Gold Hyper Rare',
    icon: '👑',
    items: [
      { subsection: 'Gold' },
      { label: 'Metal', prop: 'goldDepth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Warmth', prop: 'goldWarmth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Pale gold', prop: 'paleGold', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Ambient light', prop: 'ambient', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Etch' },
      { label: 'Groove depth', prop: 'etchDepth', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Relief', prop: 'reliefStrength', min: 0, max: 20, step: 0.5 },
      { label: 'Relief shading', prop: 'reliefShading', min: 0, max: 1, step: 0.05, suffix: '%' },
      { subsection: 'Highlight' },
      { label: 'Intensity', prop: 'specIntensity', min: 0, max: 2, step: 0.05 },
      { label: 'Radius', prop: 'specRadius', min: 0.1, max: 1.5, step: 0.05 },
      { label: 'Glint sharpness', prop: 'specSharpness', min: 1, max: 32, step: 1 },
      { label: 'Art glints', prop: 'artShine', min: 0, max: 2, step: 0.05 },
      { subsection: 'Rainbow sheen' },
      { label: 'Scale', prop: 'rainbowScale', min: 0.1, max: 4, step: 0.05 },
      { label: 'Tilt shift', prop: 'rainbowShift', min: 0, max: 8, step: 0.1 },
      { label: 'Opacity', prop: 'rainbowOpacity', min: 0, max: 1, step: 0.05, suffix: '%' },
      { label: 'Saturation', prop: 'rainbowSaturation', min: 0, max: 2, step: 0.05 },
      { subsection: 'Overall' },
      { label: 'Brightness', prop: 'baseBrightness', min: 0.5, max: 2, step: 0.05 },
      { label: 'Contrast', prop: 'baseContrast', min: 0, max: 3, step: 0.05 },
    ],
  },
]

function sliderProps(section: ShaderSection): string[] {
  return section.items.filter((item): item is SliderDef => !isSubsection(item)).map((s) => s.prop)
}

function formatNum(v: number): string {
  return v % 1 === 0 ? v.toFixed(1) : parseFloat(v.toPrecision(6)).toString()
}

/** Copies the values as lines ready to paste into defaults.ts. */
async function copySettings(section: ShaderSection) {
  const shaderConfig = getShaderObj(section)
  const lines = sliderProps(section).map((p) => `  ${p}: ${formatNum(shaderConfig[p]!)},`)
  await navigator.clipboard.writeText(lines.join('\n'))
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

function resetFoil(section: ShaderSection) {
  Object.assign(store.config.shaders[section.shaderKey], DEFAULT_CONFIG.shaders[section.shaderKey])
}

const currentCardHoloType = computed(() => {
  const id = store.inspectedCardId ?? store.currentCardId
  return CARD_CATALOG.value.find((c) => c.id === id)?.holoType
})
const currentHasControls = computed(() => sections.some((s) => s.id === currentCardHoloType.value))

/** A foil chosen in the picker; cleared when the card in front changes foil. */
const picked = ref<string | null>(null)
watch(currentCardHoloType, () => (picked.value = null))

const activeId = computed({
  get: () =>
    picked.value ?? (currentHasControls.value ? currentCardHoloType.value! : sections[0]!.id),
  set: (id) => (picked.value = id),
})
const activeSection = computed(() => sections.find((s) => s.id === activeId.value)!)
</script>

<template>
  <label class="tune-row">
    <span>Foil</span>
    <select v-model="activeId" class="tune-select">
      <option v-for="s in sections" :key="s.id" :value="s.id">{{ s.title }}</option>
    </select>
  </label>
  <p v-if="!currentHasControls && currentCardHoloType" class="tune-note">
    The card in front uses a foil without controls yet ({{ currentCardHoloType }}).
  </p>

  <section class="tune-section">
    <template v-for="(item, i) in activeSection.items" :key="`${activeSection.id}-${i}`">
      <h3 v-if="isSubsection(item)">{{ item.subsection }}</h3>
      <TuneSlider
        v-else
        v-model="getShaderObj(activeSection)[item.prop]!"
        :label="item.label"
        :min="item.min"
        :max="item.max"
        :step="item.step"
        :display="displayValue(activeSection, item)"
      />
    </template>
  </section>

  <div class="tune-actions">
    <button class="tune-btn" @click="copySettings(activeSection)">
      {{ copied ? 'Copied' : 'Copy settings' }}
    </button>
    <button class="tune-btn" @click="resetFoil(activeSection)">Reset this foil</button>
  </div>
</template>
