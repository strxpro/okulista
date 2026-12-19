/*
 * Program WebGL bez postoju strony. Kompilacja shaderów dzieje się w procesie karty graficznej (na Windows ANGLE tłumaczy
 * je na HLSL i kompiluje D3D), a pierwsze pytanie o wynik (LINK_STATUS, COMPILE_STATUS, getUniformLocation) czeka, aż
 * skończy: duży shader to od kilkudziesięciu ms do ponad 2 s zatrzymanej strony (okulary w hero, siatka oprawek).
 * Z KHR_parallel_shader_compile karta kompiluje w tle, a my pytamy o wynik dopiero, gdy COMPLETION_STATUS_KHR mówi, że
 * jest gotowy. Bez rozszerzenia działa jak dotąd (od razu, z czekaniem).
 */
type GL = WebGLRenderingContext | WebGL2RenderingContext;
const COMPLETION_STATUS_KHR = 0x91b1;

/**
 * Kompiluje i łączy program. Zwraca null, gdy kontekst zginął, przerwano (przerwij() == true) albo shader ma błąd
 * (wtedy z dziennikiem w konsoli pod podpisem). Po sukcesie program nie jest jeszcze użyty (useProgram robi wołający).
 */
export async function programWTle(gl: GL, vs: string, fs: string, podpis: string, przerwij?: () => boolean): Promise<WebGLProgram | null> {
  const rownolegle = gl.getExtension("KHR_parallel_shader_compile");
  const p = gl.createProgram();
  if (!p) return null;
  const sh: WebGLShader[] = [];
  for (const [typ, zrodlo] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const h = gl.createShader(typ);
    if (!h) return null;
    gl.shaderSource(h, zrodlo);
    gl.compileShader(h);
    gl.attachShader(p, h);
    sh.push(h);
  }
  gl.linkProgram(p);
  if (rownolegle) {
    /* pytanie o COMPLETION_STATUS nie czeka na kartę; co klatkę, aż gotowe */
    while (!gl.getProgramParameter(p, COMPLETION_STATUS_KHR)) {
      await new Promise((r) => setTimeout(r, 16));
      if (gl.isContextLost() || przerwij?.()) return null;
    }
  }
  if (gl.isContextLost() || przerwij?.()) return null;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.warn(`[${podpis}] shader:`, ...sh.map((h) => gl.getShaderInfoLog(h)), gl.getProgramInfoLog(p));
    gl.deleteProgram(p);
    return null;
  }
  return p;
}
