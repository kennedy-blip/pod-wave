<script>
  import { onMount, onDestroy } from 'svelte';
  import fragSrc from '../../shaders/wave-underlay.frag?raw';

  let { playing = false, unplayedCount = 1, theme = 'obsidian' } = $props();
  let canvas = $state();
  let raf = null;

  const VERT_SRC = `#version 300 es
  in vec2 aPos;
  out vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }`;

  function themeBg(t) {
    if (t === 'frost') return [0.933, 0.949, 0.973];
    if (t === 'night-booth') return [0.039, 0.012, 0.008];
    if (t === 'eco-glass') return [0.063, 0.078, 0.11];
    return [0.031, 0.039, 0.063];
  }

  onMount(() => {
    if (theme === 'eco-glass' || !canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) return;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uPlaying = gl.getUniformLocation(prog, 'uPlaying');
    const uStrand = gl.getUniformLocation(prog, 'uStrandCount');
    const uHue = gl.getUniformLocation(prog, 'uHueShift');
    const uBg = gl.getUniformLocation(prog, 'uBgColor');

    const start = performance.now();
    const render = () => {
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        gl.viewport(0, 0, canvas.width, canvas.height);
      }
      const t = (performance.now() - start) / 1000;
      const hour = new Date().getHours();
      const hueShift = hour < 9 ? 0.08 : hour < 17 ? 0.52 : 0.76;
      const bg = themeBg(theme);

      gl.uniform1f(uTime, t);
      gl.uniform1f(uPlaying, playing ? 1.0 : 0.0);
      gl.uniform1f(uStrand, Math.max(2, Math.min(8, unplayedCount + 2)));
      gl.uniform1f(uHue, hueShift);
      gl.uniform3f(uBg, bg[0], bg[1], bg[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
  });

  onDestroy(() => {
    if (raf) cancelAnimationFrame(raf);
  });
</script>

{#if theme === 'eco-glass'}
  <div class="eco-bg"></div>
{:else}
  <canvas bind:this={canvas} class="wave-canvas"></canvas>
{/if}

<style>
  .wave-canvas,
  .eco-bg {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 0;
    pointer-events: none;
  }
  .eco-bg {
    background: linear-gradient(160deg, #0b1018 0%, #141c2b 100%);
  }
</style>
