import { Mesh, MeshLambertMaterial, PlaneGeometry, Vector2 } from 'three';

// 使用棋盘坐标计算岸线。镜头移动时波纹留在水面，阴影仍由场景的同一盏太阳投射。
const water = /* glsl */ `
varying vec2 bay;
uniform float tide;
uniform vec2 extent;
uniform float island;

float seed(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}

// 水纹随光移动，拼缝与圆形扣点始终固定在海面坐标里。远景逐渐收掉小于像素的细节。
vec3 seacolor(vec2 p) {
  vec2 d = abs(p) - extent + .5;
  float street = abs(length(max(d, 0.)) + min(max(d.x,d.y),0.)) - .48;
  float beach = length(p) - min(extent.x, extent.y) + 1.66;
  float coast = island > 0. ? length(p) - island : min(street, beach);
  vec2 g = p / .342;
  vec2 cell = floor(g);
  float salt = seed(cell);
  float row = mod(cell.y, 2.);
  vec2 tile = vec2((g.x + row) * .5, g.y);
  float glaze = seed(floor(tile));
  float phase = dot(cell, vec2(.47,.8)) - tide * 1.57 + glaze * 1.2;
  float swell = .5 + .5 * sin(phase);
  float depth = smoothstep(.0, 3.2, coast + .43 * glaze + .17 * swell);
  vec3 col = mix(vec3(.024,.798,.732), vec3(.008,.304,.62), depth);
  col *= .87 + glaze * .14 + swell * .1;

  vec2 q = fract(g) - .5;
  float aa = max(.007, max(fwidth(g.x), fwidth(g.y)));
  float detail = 1. - smoothstep(.065, .46, aa);
  vec2 edge = (.5 - abs(fract(tile) - .5)) * vec2(2., 1.);
  float seam = 1. - smoothstep(.0, .021 + aa, min(edge.x, edge.y));
  col *= 1. - .2 * seam * detail;
  // 浅滩多用透亮圆扣，深水交错铺设光面砖。明边和暗边与岛上的阳光同向。
  float peg = step(.61, glaze) * detail;
  float cap = 1. - smoothstep(.232 - aa, .232 + aa, length(q));
  float foot = 1. - smoothstep(.235 - aa, .27 + aa, length(q - vec2(.035,-.04)));
  col *= 1. + peg * (.31 * cap - .245 * foot);
  float rim = 1. - smoothstep(0., .039 + aa, abs(length(q) - .226));
  col += vec3(.12,.24,.28) * rim * clamp(q.y - q.x, .0, .3) * peg;
  // 成段的白色小砖在岸线和浪脊依次亮起。
  float foam = (1. - smoothstep(.09,.39,abs(coast - .12))) * smoothstep(.3,.96,swell);
  float flare = smoothstep(.78,1.,salt) * smoothstep(.79,1.,swell);
  vec2 wave = abs(q) - vec2(.363,.094);
  float chip = 1. - smoothstep(-.02, .019 + aa, max(wave.x,wave.y));
  col = mix(col, vec3(.73,1.,1.), min(1., foam + flare * .79) * chip * detail);
  return col;
}
`;

/** 输入可选的单岛半径，返回带潮汐时间和棋盘范围参数的海面，由渲染器统一更新和释放。 */
export function sea(radius = 0) {
  const extent = new Vector2();
  const time = { value: 0 };
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = shader => {
    shader.uniforms.tide = time;
    shader.uniforms.island = { value: radius };
    shader.uniforms.extent = { value: extent };
    shader.vertexShader = 'varying vec2 bay;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbay = position.xz;');
    shader.fragmentShader = water + shader.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.rgb = seacolor(bay);');
  };
  const surface = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), material);
  surface.position.y = -.52;
  surface.receiveShadow = true;
  return { surface, extent, time };
}
