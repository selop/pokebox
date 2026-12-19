precision highp float;

// Gold hyper rare: the Scarlet & Violet gold cards (HYPER_RARE ·
// SV_ULTRA / SV_ULTRA_SCODIX · ETCHED). The art stays in full colour
// (a pink Mew stays pink); only what the print shows as gold becomes
// gold metal. The holo mask is no guide to which is which (on Mew ex
// it is strongest on Mew), so the gold is picked from the print's own
// hue, then shaded as metal with the etch lit as relief, as in
// gold-foil. The coloured art keeps its colours and only catches
// glints on its etched ridges.

uniform sampler2D uCardTex;
uniform sampler2D uCardBackTex;
uniform sampler2D uMaskTex;
uniform sampler2D uFoilTex;
uniform float uHasFoil;
uniform vec2 uPointer;       // eye projected onto card UV (0-1)
uniform vec2 uBackground;    // constrained 0.37-0.63
uniform float uCardOpacity;  // holo intensity 0-1
uniform float uFade;         // overall card opacity 0-1 (for transitions)

uniform float uGoldDepth;          // how far the gold print is re-shaded as gold metal
uniform float uGoldWarmth;         // 0 pale gold .. 1 deep orange gold
uniform float uPaleGold;           // how much pale cream print (the glow behind the art) counts as gold
uniform float uAmbient;            // light on the metal away from the highlight
uniform float uEtchDepth;          // how dark the etch grooves read
uniform float uReliefStrength;     // slope of the etch relief
uniform float uReliefShading;      // how much the relief darkens faces turned from the light
uniform float uSpecIntensity;      // the moving highlight
uniform float uSpecRadius;
uniform float uSpecSharpness;      // glints on the etched ridges
uniform float uArtShine;           // glints on the full-colour art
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

// How much a printed colour reads as gold ink: hues from orange-brown
// to yellow; pale cream counts as far as uPaleGold says.
float goldness(vec3 c) {
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    float chroma = hi - lo;
    float sat = chroma / max(hi, 0.001);
    // Hue in degrees, only where red or green leads and blue trails.
    float hue = -1.0;
    if (chroma > 0.02 && c.b <= min(c.r, c.g) + 0.01) {
        hue = c.r >= c.g ? 60.0 * (c.g - c.b) / chroma : 60.0 * (2.0 - (c.r - c.b) / chroma);
    }
    // Dark reddish browns are the gold's shadows; bright reds are art.
    float low = max(smoothstep(14.0, 24.0, hue), smoothstep(3.0, 10.0, hue) * (1.0 - smoothstep(0.35, 0.6, hi)));
    float band = low * (1.0 - smoothstep(60.0, 68.0, hue));
    float saturated = band * smoothstep(0.12, 0.3, sat);
    float pale = uPaleGold * (1.0 - smoothstep(0.08, 0.3, sat)) * smoothstep(0.6, 0.85, hi)
        * (hue < 0.0 ? 0.6 : 1.0);
    return max(saturated, pale);
}

void main() {
    vec2 uv = vUv;
    vec4 cardColor = texture2D(uCardTex, uv);

    if (!gl_FrontFacing) {
        vec4 backColor = texture2D(uCardBackTex, uv);
        gl_FragColor = vec4(backColor.rgb, backColor.a * uFade);
        return;
    }

    vec3 base = cardColor.rgb;
    float mask = texture2D(uMaskTex, uv).r;
    float etch = uHasFoil > 0.5 ? texture2D(uFoilTex, uv).r : 0.5;
    // The mask is black under the ink (text, symbols), which stays as printed.
    float foiled = smoothstep(0.08, 0.3, mask) * uCardOpacity;

    if (foiled < 0.01) {
        gl_FragColor = vec4(base, cardColor.a * uFade);
        return;
    }

    float gold = goldness(base);
    vec3 n = etchNormal(uFoilTex, uv, uReliefStrength, uHasFoil);
    float spot = goldSpot(uv, uPointer, uSpecRadius);

    // ── Gold: the print re-shaded as metal ──────────────────────
    vec3 body = goldBody(base, uGoldWarmth, uGoldDepth);
    body *= mix(1.0, 0.55 + 0.45 * etch, uEtchDepth * uHasFoil);
    vec3 metal = goldLit(body, n, uv, uPointer, uBackground, spot, etch,
                         uGoldWarmth, uAmbient, uReliefShading, uSpecIntensity, uSpecSharpness);
    metal = goldSheen(metal, uv, uBackground, etch, uHasFoil, spot,
                      uRainbowScale, uRainbowShift, uRainbowOpacity, uRainbowSaturation);
    metal = goldGrade(metal, uBaseBrightness, uBaseContrast);

    // ── Art: its own colours, glints on the etched ridges ───────
    vec3 L = normalize(vec3((uPointer - uv) * 1.6 + (uBackground - 0.5) * 2.0, 1.0));
    float glint = pow(max(dot(n, L), 0.0), uSpecSharpness) * spot;
    // Screened towards white, so the art never darkens and never clips.
    vec3 art = mix(base, vec3(1.0), clamp(glint * uArtShine * mix(0.4, 1.0, etch), 0.0, 1.0) * 0.6);

    vec3 result = mix(base, mix(art, metal, gold), foiled);
    gl_FragColor = vec4(clamp(result, 0.0, 1.0), cardColor.a * uFade);
}
