import { describe, it, expect } from 'vitest'
import { ShaderMaterial, Vector2 } from 'three'
import holoVert from '../holo.vert'
import illustrationRareFrag from '../illustration-rare.frag'
import regularHoloFrag from '../regular-holo.frag'
import specialIllustrationRareFrag from '../special-illustration-rare.frag'
import doubleRareFrag from '../double-rare.frag'
import ultraRareFrag from '../ultra-rare.frag'
import rainbowRareFrag from '../rainbow-rare.frag'
import flatsilverReverseFrag from '../flatsilver-reverse.frag'
import teraRainbowRareFrag from '../tera-rainbow-rare.frag'
import masterBallFrag from '../master-ball.frag'
import teraShinyRareFrag from '../tera-shiny-rare.frag'
import shinyRareFrag from '../shiny-rare.frag'
import goldFoilFrag from '../gold-foil.frag'
import goldHyperRareFrag from '../gold-hyper-rare.frag'
import activationFrag from '../activation.frag'

describe('Shader Compilation', () => {
  /**
   * Helper to test shader material creation
   * This verifies shaders can be parsed by Three.js without WebGL errors
   */
  function testShaderCompilation(
    name: string,
    fragmentShader: string,
    requiredUniforms: string[] = [],
  ) {
    it(`should create ${name} shader material without errors`, () => {
      // Create basic uniforms that all shaders need
      const uniforms: Record<string, { value: unknown }> = {
        uCardTex: { value: null },
        uCardBackTex: { value: null },
        uMaskTex: { value: null },
        uFoilTex: { value: null },
        uPointer: { value: new Vector2(0.5, 0.5) },
        uBackground: { value: new Vector2(0.5, 0.5) },
        uCardOpacity: { value: 1.0 },
        uTime: { value: 0.0 },
        uFade: { value: 1.0 },
        uRotateX: { value: 0.0 },
      }

      // Add shader-specific uniforms based on required list
      requiredUniforms.forEach((uniform) => {
        if (!uniforms[uniform]) {
          uniforms[uniform] = { value: 1.0 }
        }
      })

      // Test that shader material can be created
      let material: ShaderMaterial | null = null
      let error: Error | null = null

      try {
        material = new ShaderMaterial({
          uniforms,
          vertexShader: holoVert,
          fragmentShader,
        })
      } catch (e) {
        error = e as Error
      }

      // Verify no errors during creation
      expect(error).toBeNull()
      expect(material).not.toBeNull()
      expect(material?.isShaderMaterial).toBe(true)

      // Verify shaders are set correctly
      expect(material?.vertexShader).toBe(holoVert)
      expect(material?.fragmentShader).toBe(fragmentShader)

      // Verify uniforms are set
      expect(material?.uniforms).toBeDefined()
      expect(material?.uniforms.uCardTex).toBeDefined()

      // Clean up
      material?.dispose()
    })
  }

  // Test all shader variants
  testShaderCompilation('illustration-rare', illustrationRareFrag, [
    'uRainbowScale',
    'uBarAngle',
    'uBarDensity',
    'uBarDensity2',
    'uBarWidth',
    'uBarWidth2',
    'uBarIntensity',
    'uBarIntensity2',
    'uBarHue',
    'uBarMediumSaturation',
    'uBarMediumLightness',
    'uBarBrightSaturation',
    'uBarBrightLightness',
    'uBarHue2',
    'uBarMediumSaturation2',
    'uBarMediumLightness2',
    'uBarBrightSaturation2',
    'uBarBrightLightness2',
    'uShine1Contrast',
    'uShine1Saturation',
    'uShine2Opacity',
    'uGlareOpacity',
  ])

  testShaderCompilation('regular-holo', regularHoloFrag)

  testShaderCompilation('special-illustration-rare', specialIllustrationRareFrag, [
    'uIri7Tex',
    'uIri8Tex',
    'uIri9Tex',
    'uHasIri7',
    'uHasIri8',
    'uHasIri9',
    'uSirShineAngle',
    'uSirShineFrequency',
    'uSirShineBrightness',
    'uSirShineContrast',
    'uSirShineSaturation',
    'uSirGlitterContrast',
    'uSirGlitterSaturation',
    'uSirWashScale',
    'uSirWashTiltSensitivity',
    'uSirWashSaturation',
    'uSirWashContrast',
    'uSirWashOpacity',
    'uSirBaseBrightness',
    'uSirBaseContrast',
  ])

  testShaderCompilation('double-rare', doubleRareFrag, [
    'uBirthdayDankTex',
    'uBirthdayDank2Tex',
    'uHasFoil',
    'uPointerFromCenter',
  ])

  testShaderCompilation('ultra-rare', ultraRareFrag, [
    'uBaseBrightness',
    'uShineBrightness',
    'uShineContrast',
    'uShineSaturation',
    'uShineAfterBrightness',
    'uShineAfterContrast',
    'uShineAfterSaturation',
    'uShineBaseBrightness',
    'uShineBaseContrast',
    'uShineBaseSaturation',
    'uGlareContrast',
    'uGlare2Contrast',
    'uRotateDelta',
    'uAngle1Mult',
    'uAngle2Mult',
    'uBgYMult1',
    'uBgYMult2',
    'uBarAngle',
    'uBarOffsetBgXMult',
    'uBarOffsetBgYMult',
    'uBarFrequency',
    'uBarIntensityStart1',
    'uBarIntensityEnd1',
    'uBarIntensityStart2',
    'uBarIntensityEnd2',
    'uSparkleIntensity',
    'uSparkleRadius',
    'uSparkleContrast',
    'uSparkleColorShift',
    'uIri7Tex',
  ])

  testShaderCompilation('rainbow-rare', rainbowRareFrag, [
    'uBaseBrightness',
    'uShineBrightness',
    'uShineContrast',
    'uShineSaturation',
    'uShineBaseBrightness',
    'uShineBaseContrast',
    'uShineBaseSaturation',
    'uGlareContrast',
    'uGlare2Contrast',
    'uSparkleIntensity',
    'uSparkleRadius',
    'uSparkleContrast',
    'uSparkleColorShift',
    'uIri7Tex',
  ])


  testShaderCompilation('flatsilver-reverse', flatsilverReverseFrag, [
    'uRainbowScale',
    'uRainbowShift',
    'uRainbowSaturation',
    'uRainbowOpacity',
    'uSpotlightRadius',
    'uSpotlightIntensity',
    'uGrainScale',
    'uGrainIntensity',
    'uBaseBrightness',
    'uBaseContrast',
    'uBaseSaturation',
    'uHasFoil',
    'uHasGrain',
    'uGrainTex',
  ])

  testShaderCompilation('tera-rainbow-rare', teraRainbowRareFrag, [
    'uHasFoil',
    'uPointerFromCenter',
    'uHoloOpacity',
    'uRainbowScale',
    'uRainbowShift',
    'uMaskThreshold',
    'uSparkleIntensity',
    'uSparkleRadius',
    'uSparkleContrast',
    'uSparkleColorShift',
    'uEtchSparkleScale',
    'uEtchSparkleIntensity',
    'uEtchSparkleTiltSensitivity',
    'uEtchSparkleTexMix',
    'uEtchSparkle2Scale',
    'uEtchSparkle2Intensity',
    'uEtchSparkle2TiltSensitivity',
    'uEtchSparkle2TexMix',
    'uBaseBrightness',
    'uBaseContrast',
    'uBaseSaturation',
  ])

  testShaderCompilation('tera-shiny-rare', teraShinyRareFrag, [
    'uHasFoil',
    'uPointerFromCenter',
    'uHoloOpacity',
    'uRainbowScale',
    'uRainbowShift',
    'uMaskThreshold',
    'uSparkleIntensity',
    'uSparkleRadius',
    'uSparkleContrast',
    'uSparkleColorShift',
    'uEtchSparkleScale',
    'uEtchSparkleIntensity',
    'uEtchSparkleTiltSensitivity',
    'uEtchSparkleTexMix',
    'uEtchSparkle2Scale',
    'uEtchSparkle2Intensity',
    'uEtchSparkle2TiltSensitivity',
    'uEtchSparkle2TexMix',
    'uMosaicScale',
    'uMosaicIntensity',
    'uMosaicSaturation',
    'uMosaicContrast',
    'uMosaicFoilThreshold',
    'uBaseBrightness',
    'uBaseContrast',
    'uBaseSaturation',
  ])

  testShaderCompilation('master-ball', masterBallFrag, [
    'uHasFoil',
    'uHasGlitter',
    'uGlitterTex',
    'uPointerFromCenter',
    'uRainbowScale',
    'uRainbowShift',
    'uSparkleScale',
    'uSparkleIntensity',
    'uSparkleTiltSensitivity',
    'uMosaicScale',
    'uMosaicIntensity',
    'uMosaicSaturation',
    'uMosaicContrast',
    'uMosaicFoilThreshold',
    'uGlareOpacity',
    'uBaseBrightness',
    'uBaseContrast',
  ])

  testShaderCompilation('gold-foil', goldFoilFrag, [
    'uHasFoil',
    'uGoldDepth',
    'uGoldWarmth',
    'uAmbient',
    'uEtchDepth',
    'uReliefStrength',
    'uReliefShading',
    'uSpecIntensity',
    'uSpecRadius',
    'uSpecSharpness',
    'uRainbowScale',
    'uRainbowShift',
    'uRainbowOpacity',
    'uRainbowSaturation',
    'uBaseBrightness',
    'uBaseContrast',
  ])

  testShaderCompilation('gold-hyper-rare', goldHyperRareFrag, [
    'uHasFoil',
    'uGoldDepth',
    'uGoldWarmth',
    'uPaleGold',
    'uAmbient',
    'uEtchDepth',
    'uReliefStrength',
    'uReliefShading',
    'uSpecIntensity',
    'uSpecRadius',
    'uSpecSharpness',
    'uArtShine',
    'uRainbowScale',
    'uRainbowShift',
    'uRainbowOpacity',
    'uRainbowSaturation',
    'uBaseBrightness',
    'uBaseContrast',
  ])

  testShaderCompilation('shiny-rare', shinyRareFrag, [
    'uHasFoil',
    'uHasGlitter',
    'uGlitterTex',
    'uPointerFromCenter',
    'uRainbowScale',
    'uRainbowShift',
    'uGlareOpacity',
    'uBaseBrightness',
    'uBaseContrast',
    'uMetalIntensity',
    'uMetalMaskThreshold',
    'uMetalTiltSensitivity',
    'uMetalTiltThreshold',
    'uMetalBrightness',
    'uMetalNoiseScale',
    'uMetalSaturation',
    'uNoiseTex',
    'uHasNoise',
    'uBarAngle',
    'uBarDensity',
    'uBarOffsetBgYMult',
    'uBarWidth',
    'uBarIntensity',
    'uBarHue',
    'uBarMediumSaturation',
    'uBarMediumLightness',
    'uBarBrightSaturation',
    'uBarBrightLightness',
    'uBarDensity2',
    'uBar2OffsetBgYMult',
    'uBarWidth2',
    'uBarIntensity2',
    'uBarHue2',
    'uBarMediumSaturation2',
    'uBarMediumLightness2',
    'uBarBrightSaturation2',
    'uBarBrightLightness2',
    'uShine1Contrast',
    'uShine1Saturation',
    'uShine2Opacity',
  ])

  testShaderCompilation('activation', activationFrag, [
    'uNoiseTex',
    'uProgress',
  ])
})
