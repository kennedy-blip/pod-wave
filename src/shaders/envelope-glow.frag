#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uProgress;
uniform float uEnvelope[64];
uniform vec3 uAccent;

void main() {
  vec2 uv = vUv;
  float idxF = clamp(uv.x * 63.0, 0.0, 63.0);
  int idx = int(idxF);
  float amp = clamp((uEnvelope[idx] + 60.0) / 60.0, 0.04, 1.0);

  float center = 0.5 + sin(uv.x * 8.0 + uTime * 0.8) * 0.02;
  float dist = abs(uv.y - center);
  float ribbon = smoothstep(amp * 0.36, 0.0, dist);

  // Silence regions (low amp) render as dimmed gaps
  float silenceDim = smoothstep(0.12, 0.28, amp);
  float playedMask = uv.x <= uProgress ? 1.0 : 0.42;

  vec3 col = uAccent * ribbon * silenceDim * playedMask;
  fragColor = vec4(col, ribbon * 0.75 * silenceDim);
}
