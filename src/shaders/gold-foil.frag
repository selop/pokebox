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

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float etchAt(vec2 uv) {
    return texture2D(uFoilTex, uv).r;
}

void main() {
    vec2 uv = vUv;
    vec4 cardColor = texture2D(uCardTex, uv);

    if (!gl_FrontFacing) {
        vec4 backColor = texture2D(uCardBackTex, uv);
        gl_FragColor = vec4(backColor.rgb, backColor.a * uFade);
        return;
    }

    float mask = texture2D(uMaskTex, uv).r;
    float etch = uHasFoil > 0.5 ? etchAt(uv) : 0.5;
    // The mask is grey (~0.7) over the art and white on the frame;
    // black under the ink (text, symbols), which stays as printed.
    float metal = smoothstep(0.2, 0.6, mask) * uCardOpacity;

    if (metal < 0.01) {
        gl_FragColor = vec4(cardColor.rgb, cardColor.a * uFade);
        return;
    }

    vec3 base = cardColor.rgb;
    float lum = dot(base, LUMA);

    // ── Gold body: the printed yellow re-shaded as metal ─────────
    vec3 goldDark = mix(vec3(0.36, 0.26, 0.04), vec3(0.40, 0.20, 0.02), uGoldWarmth);
    vec3 goldMid = mix(vec3(0.96, 0.80, 0.24), vec3(0.96, 0.64, 0.12), uGoldWarmth);
    vec3 goldLight = mix(vec3(1.00, 0.96, 0.70), vec3(1.00, 0.88, 0.50), uGoldWarmth);
    vec3 body = mix(base, mix(goldDark, goldMid, smoothstep(0.05, 0.85, lum)), uGoldDepth);
    // Etch grooves (dark in the etch map) are matte and darker: they
    // draw the art's line work into the metal.
    body *= mix(1.0, 0.55 + 0.45 * etch, uEtchDepth * uHasFoil);

    // ── Etch relief: a normal from the etch map's slope ─────────
    vec2 px = vec2(1.0 / 1466.0, 1.0 / 2048.0); // the etch maps' texel
    float ex = etchAt(uv + vec2(px.x, 0.0)) - etchAt(uv - vec2(px.x, 0.0));
    float ey = etchAt(uv + vec2(0.0, px.y)) - etchAt(uv - vec2(0.0, px.y));
    vec3 n = normalize(vec3(-ex * uReliefStrength, -ey * uReliefStrength, 1.0) * vec3(uHasFoil, uHasFoil, 1.0));

    // Light comes from where the eye is: the highlight sits under the
    // pointer, and the tilt leans every facet towards or away from it.
    vec2 toLight = uPointer - uv;
    vec3 L = normalize(vec3(toLight * 1.6 + (uBackground - 0.5) * 2.0, 1.0));
    float facing = max(dot(n, L), 0.0);
    float shade = mix(1.0, facing, uReliefShading);

    float d = length(toLight);
    float spot = exp(-(d * d) / max(uSpecRadius * uSpecRadius, 0.001));
    // Ridges turned to the light glint inside the highlight.
    float glint = pow(facing, uSpecSharpness) * spot;

    vec3 lit = body * (uAmbient + (1.0 - uAmbient) * spot) * shade;
    lit += goldLight * (spot * 0.35 + glint * 0.65) * uSpecIntensity * mix(0.6, 1.0, etch);

    // ── Rainbow sheen: colour without extra light ────────────────
    float t = (uv.x * 0.6 + uv.y) * uRainbowScale
        + (uBackground.x + uBackground.y - 1.0) * uRainbowShift
        + etch * 0.35;
    vec3 rainbow = adjustSaturate(sunpillarGradient(t), uRainbowSaturation);
    float litLum = dot(lit, LUMA);
    // Same brightness as the metal, capped so blues stay blue instead of clipping white.
    vec3 tinted = rainbow * min(litLum / max(dot(rainbow, LUMA), 0.001), 1.15);
    float sheen = uRainbowOpacity * mix(0.35, 1.0, spot) * mix(0.4, 1.0, etch * uHasFoil + (1.0 - uHasFoil));
    lit = mix(lit, tinted, clamp(sheen, 0.0, 1.0));

    // ── Grade and a soft shoulder so highlights roll off ─────────
    lit = adjustContrast(adjustBrightness(lit, uBaseBrightness), uBaseContrast);
    vec3 over = max(lit - 0.75, 0.0);
    lit = max(min(lit, 0.75) + over / (1.0 + over * 2.0), 0.0);

    vec3 result = mix(base, lit, metal);
    gl_FragColor = vec4(clamp(result, 0.0, 1.0), cardColor.a * uFade);
}
