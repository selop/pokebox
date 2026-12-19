precision highp float;

// Gold foil: the Mega Hyper Rare's ULTRA_GOLD_RAINBOW cold foil.
// The printed front is flat yellow ink; the real card is polished gold
// metal whose etched line pattern catches the light and throws a
// rainbow sheen as you move. So the yellow is re-shaded as gold metal
// (dark in the etch grooves, lit by a moving highlight), the etch
// relief is lit as a surface, and a luminosity-preserving rainbow
// slides across the etched areas. Everything stays under a soft
// shoulder so the art never blows out to flat yellow.

uniform sampler2D uCardTex;
uniform sampler2D uCardBackTex;
uniform sampler2D uMaskTex;
uniform sampler2D uFoilTex;
uniform float uHasFoil;
uniform vec2 uPointer;       // eye projected onto card UV (0-1)
uniform vec2 uBackground;    // constrained 0.37-0.63
uniform float uCardOpacity;  // holo intensity 0-1
uniform float uFade;         // overall card opacity 0-1 (for transitions)

uniform float uGoldDepth;          // how far the flat yellow is re-shaded as gold metal
uniform float uGoldWarmth;         // 0 pale gold .. 1 deep orange gold
uniform float uAmbient;            // light on the metal away from the highlight
uniform float uEtchDepth;          // how dark the etch grooves read
uniform float uReliefStrength;     // slope of the etch relief
uniform float uReliefShading;      // how much the relief darkens faces turned from the light
uniform float uSpecIntensity;      // the moving highlight
uniform float uSpecRadius;
uniform float uSpecSharpness;      // glints on the etched ridges
uniform float uRainbowScale;
uniform float uRainbowShift;       // how far the rainbow slides with the eye
uniform float uRainbowOpacity;
uniform float uRainbowSaturation;
uniform float uBaseBrightness;
uniform float uBaseContrast;

varying vec2 vUv;

#include "common/blend.glsl"
#include "common/filters.glsl"
#include "common/rainbow.glsl"
#include "common/gold-metal.glsl"

void main() {
    vec2 uv = vUv;
    vec4 cardColor = texture2D(uCardTex, uv);

    if (!gl_FrontFacing) {
        vec4 backColor = texture2D(uCardBackTex, uv);
        gl_FragColor = vec4(backColor.rgb, backColor.a * uFade);
        return;
    }

    float mask = texture2D(uMaskTex, uv).r;
    float etch = uHasFoil > 0.5 ? texture2D(uFoilTex, uv).r : 0.5;
    // The mask is grey (~0.7) over the art and white on the frame;
    // black under the ink (text, symbols), which stays as printed.
    float metal = smoothstep(0.2, 0.6, mask) * uCardOpacity;

    if (metal < 0.01) {
        gl_FragColor = vec4(cardColor.rgb, cardColor.a * uFade);
        return;
    }

    vec3 base = cardColor.rgb;

    // The printed yellow re-shaded as metal; etch grooves (dark in the
    // etch map) are matte and darker, drawing the line work into it.
    vec3 body = goldBody(base, uGoldWarmth, uGoldDepth);
    body *= mix(1.0, 0.55 + 0.45 * etch, uEtchDepth * uHasFoil);

    vec3 n = etchNormal(uFoilTex, uv, uReliefStrength, uHasFoil);
    float spot = goldSpot(uv, uPointer, uSpecRadius);
    vec3 lit = goldLit(body, n, uv, uPointer, uBackground, spot, etch,
                       uGoldWarmth, uAmbient, uReliefShading, uSpecIntensity, uSpecSharpness);
    lit = goldSheen(lit, uv, uBackground, etch, uHasFoil, spot,
                    uRainbowScale, uRainbowShift, uRainbowOpacity, uRainbowSaturation);
    lit = goldGrade(lit, uBaseBrightness, uBaseContrast);

    vec3 result = mix(base, lit, metal);
    gl_FragColor = vec4(clamp(result, 0.0, 1.0), cardColor.a * uFade);
}
