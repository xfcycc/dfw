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

float swell(vec2 p) {
  vec2 a = floor(p), b = fract(p);
  b = b * b * (3. - 2. * b);
  return mix(mix(seed(a), seed(a + vec2(1,0)), b.x),
             mix(seed(a + vec2(0,1)), seed(a + vec2(1)), b.x), b.y);
}

// 海面按离岸距离由浅绿过渡到青蓝，经过码头和岸边时形成白色浪线。
vec3 seacolor(vec2 p) {
  float t = tide;
  vec2 d = abs(p) - extent + .5;
  float street = abs(length(max(d, 0.)) + min(max(d.x,d.y),0.)) - .48;
  float beach = length(p) - min(extent.x, extent.y) + 1.66;
  float coast = island > 0. ? length(p) - island : min(street, beach);
  float wave = swell(p * 2.5 + vec2(-t * .17,t * .14));
  float current = swell(p * .6 + vec2(t * .08,0.));
  float depth = smoothstep(.0, 2.9, coast + .7 * current + .16 * wave);
  vec3 col = mix(vec3(.065,.805,.714), vec3(.014,.335,.56), depth);
  col *= .90 + current * .14 + wave * .12;
  float shore = coast + wave * .081 + sin(4.0*p.y - 1.6*t) * .018;
  float band = abs(shore - .118 - sin(t * 1.6 + 3.4 * wave) * .04);
  col = mix(col, vec3(.69,.985,.91), .72 * (1. - smoothstep(.01,.052,band)) * (.35 + wave));
  col *= .82 + .18 * smoothstep(.0,.14,coast);

  // 分布不均匀的短波和闪光点，不使用屏幕空间噪声。
  vec2 flow = p * vec2(1.25,3.6) + vec2(.17*t, .12*sin(p.x*3. + t));
  float salt = seed(floor(flow));
  vec2 q = fract(flow) - .5;
  q.x += .26 * sin(salt * 31. + t * .82);
  q.y += .25 * sin(salt * 73.);
  float glint = 1. - smoothstep(.0,.06,abs(q.y) + q.x * q.x * 1.9);
  float glow = smoothstep(.32,1.,sin(3. * t + salt * 150.));
  col += vec3(.5,.57,.42) * glint * (glow + .2) * smoothstep(.21,.68,salt);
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
