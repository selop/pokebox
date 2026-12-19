// ── Gold metal: shared by gold-foil and gold-hyper-rare ──────
// Re-shades a print as polished gold under a highlight that follows
// the eye, lights the etch foil as relief, and slides a rainbow sheen
// across it. Needs common/filters.glsl and common/rainbow.glsl.

const vec3 GOLD_LUMA = vec3(0.2126, 0.7152, 0.0722);

// The print's luminance mapped onto a gold ramp, dark to mid.
vec3 goldBody(vec3 base, float warmth, float depth) {
    vec3 goldDark = mix(vec3(0.36, 0.26, 0.04), vec3(0.40, 0.20, 0.02), warmth);
    vec3 goldMid = mix(vec3(0.96, 0.80, 0.24), vec3(0.96, 0.64, 0.12), warmth);
    float lum = dot(base, GOLD_LUMA);
    return mix(base, mix(goldDark, goldMid, smoothstep(0.05, 0.85, lum)), depth);
}

vec3 goldHighlight(float warmth) {
    return mix(vec3(1.00, 0.96, 0.70), vec3(1.00, 0.88, 0.50), warmth);
}

// A surface normal from the etch map's slope (flat without a foil).
vec3 etchNormal(sampler2D etchTex, vec2 uv, float strength, float hasFoil) {
    vec2 px = vec2(1.0 / 1466.0, 1.0 / 2048.0); // the etch maps' texel
    float ex = texture2D(etchTex, uv + vec2(px.x, 0.0)).r - texture2D(etchTex, uv - vec2(px.x, 0.0)).r;
    float ey = texture2D(etchTex, uv + vec2(0.0, px.y)).r - texture2D(etchTex, uv - vec2(0.0, px.y)).r;
    return normalize(vec3(-ex * strength, -ey * strength, 1.0) * vec3(hasFoil, hasFoil, 1.0));
}

// The highlight under the pointer: 1 at its centre, falling off with radius.
float goldSpot(vec2 uv, vec2 pointer, float radius) {
    vec2 d = pointer - uv;
    return exp(-dot(d, d) / max(radius * radius, 0.001));
}

// Light comes from where the eye is: the tilt leans every facet
// towards or away from it, and ridges turned to it glint in the spot.
vec3 goldLit(vec3 body, vec3 n, vec2 uv, vec2 pointer, vec2 background, float spot, float etch,
             float warmth, float ambient, float reliefShading,
             float specIntensity, float specSharpness) {
    vec3 L = normalize(vec3((pointer - uv) * 1.6 + (background - 0.5) * 2.0, 1.0));
    float facing = max(dot(n, L), 0.0);
    float shade = mix(1.0, facing, reliefShading);
    float glint = pow(facing, specSharpness) * spot;
    vec3 lit = body * (ambient + (1.0 - ambient) * spot) * shade;
    return lit + goldHighlight(warmth) * (spot * 0.35 + glint * 0.65) * specIntensity * mix(0.6, 1.0, etch);
}

// Colour without extra light: a rainbow at the metal's own brightness,
// capped so blues stay blue instead of clipping white.
vec3 goldSheen(vec3 lit, vec2 uv, vec2 background, float etch, float hasFoil, float spot,
               float scale, float shift, float opacity, float saturation) {
    float t = (uv.x * 0.6 + uv.y) * scale + (background.x + background.y - 1.0) * shift + etch * 0.35;
    vec3 rainbow = adjustSaturate(sunpillarGradient(t), saturation);
    vec3 tinted = rainbow * min(dot(lit, GOLD_LUMA) / max(dot(rainbow, GOLD_LUMA), 0.001), 1.15);
    float sheen = opacity * mix(0.35, 1.0, spot) * mix(0.4, 1.0, etch * hasFoil + (1.0 - hasFoil));
    return mix(lit, tinted, clamp(sheen, 0.0, 1.0));
}

// Grade, then a soft shoulder so highlights roll off instead of clipping.
vec3 goldGrade(vec3 lit, float brightness, float contrast) {
    lit = adjustContrast(adjustBrightness(lit, brightness), contrast);
    vec3 over = max(lit - 0.75, 0.0);
    return max(min(lit, 0.75) + over / (1.0 + over * 2.0), 0.0);
}
