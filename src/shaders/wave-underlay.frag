#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uPlaying;
uniform float uStrandCount;
uniform float uHueShift;
uniform vec3 uBgColor;

vec3 hsl2rgb(vec3 c) {
  vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z + c.y * (rgb - 0.5) * (1.0 - abs(2.0 * c.z - 1.0));
}

void main() {
  vec2 uv = vUv;
  vec3 col = uBgColor;
  float amp = mix(0.015, 0.055, uPlaying);
  int count = int(clamp(uStrandCount, 2.0, 8.0));

  for (int i = 0; i < 8; i++) {
    if (i >= count) break;
    float fi = float(i);
    float yBase = 0.22 + fi * 0.085;
    float freq = 3.2 + fi * 0.65;
    float speed = 0.35 + fi * 0.12;
    float wave = sin(uv.x * freq + uTime * speed + fi * 1.1) * amp;
    float dist = abs(uv.y - (yBase + wave));
    float glow = smoothstep(0.025, 0.0, dist);
    vec3 strandCol = hsl2rgb(vec3(fract(uHueShift + fi * 0.05), 0.72, 0.58));
    col += strandCol * glow * 0.22;
  }

  fragColor = vec4(col, 1.0);
}
