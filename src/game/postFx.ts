/**
 * Custom radial Chromatic Aberration + subtle Overdrive Vignette ShaderPass.
 * Driven dynamically by screen-shake trauma, high combos, Nova Pierce, and boss explosions.
 */
export const PrismOverdriveShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0.0 },
    uVignetteStrength: { value: 0.16 },
    uOverdriveTint: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration;
    uniform float uVignetteStrength;
    uniform float uOverdriveTint;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 offset = centered * uAberration * (0.35 + dist * 1.65);

      float r = texture2D(tDiffuse, vUv + offset).r;
      vec4 base = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, vUv - offset).b;

      vec3 col = vec3(r, base.g, b);

      // Subtle cinema vignette + animated neon edge glow during high-combo Overdrive
      float vig = smoothstep(0.42, 0.92, dist);
      col *= (1.0 - vig * uVignetteStrength);

      if (uOverdriveTint > 0.005) {
        vec3 pulseColor = mix(
          vec3(0.06, 0.78, 0.95),
          vec3(0.95, 0.25, 0.65),
          0.5 + 0.5 * sin(uTime * 3.8 + vUv.y * 3.14159)
        );
        col += pulseColor * vig * uOverdriveTint * 0.26;
      }

      gl_FragColor = vec4(col, base.a);
    }
  `,
};
