import { Color, Float32BufferAttribute, LatheGeometry, QuadraticBezierCurve3, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';

/** 输入曲面造型和经线数量，返回圆润的公仔零件。各纬线连续变化，弯曲时连同法线一起重算。 */
function sculpt(profile: (x: number, y: number, z: number) => number[], meridians = 20) {
  const shape = new SphereGeometry(.5, meridians, Math.ceil(meridians * .625)).rotateY(-Math.PI / 2);
  const { position: p, uv } = shape.attributes;
  const shade = [], c = new Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const [a, b, d] = profile(x, y, z);
    p.setXYZ(i, a, b, d);
    uv.setY(i, .5 + y);
    // 柔和的暖色反光，保留下沿接触暗部。浅色衣服和白毛也有层次。
    c.setRGB(1, .98, .986).multiplyScalar(.84 + .16 * Math.min(1, (y + .5) * 1.6));
    shade.push(c.r, c.g, c.b);
  }
  shape.setAttribute('color', new Float32BufferAttribute(shade, 3));
  shape.computeVertexNormals();
  // 同一条接缝两侧的纹理坐标不同，法线仍然应当连续。
  const normal = shape.attributes.normal;
  for (let i = 0; i < p.count; i += meridians + 1) {
    const j = i + meridians;
    const x = (normal.getX(i) + normal.getX(j)) / 2, z = (normal.getZ(i) + normal.getZ(j)) / 2;
    const y = (normal.getY(i) + normal.getY(j)) / 2;
    normal.setXYZ(i, x, y, z);
    normal.setXYZ(j, x, y, z);
  }
  return shape;
}

/** 输入坐标与曲面指数，返回保持直径不变的软方曲线坐标。 */
function soft(x: number, power: number): number {
  return Math.sign(x) * Math.pow(Math.abs(x) * 2, power) * .5;
}

/** 无入参，返回全场景共享的脸颊、毛发、软耳、裙摆和圆润的包边，均在原点附近。 */
export function toyShapes() {
  return {
    cheek: sculpt((x, y, z) => [x * (1 - .187 * y), y, z * (1 - .132 * y)], 48),
    // 闭眼时沿脸颊弯曲的眼睑，端点向两侧收进面部。
    lid: new TubeGeometry(new QuadraticBezierCurve3(
      new Vector3(-.426, .067, -.054), new Vector3(0, -.207, .054), new Vector3(.426, .067, -.054)
    ), 12, .063, 8),
    orb: new SphereGeometry(.5, 24, 16),
    cushion: sculpt((x, y, z) => [soft(x, .68), soft(y, .68), soft(z, .68)], 24),
    pear: sculpt((x, y, z) => [x * (1 - .57 * y), y, z * (1 - .57 * y)], 24),
    petal: sculpt((x, y, z) => [x * (1 - 1.24 * y), y, z * (1 - .84 * y)]),
    lock: sculpt((x, y, z) => [x * (1 + .984 * y) + .286 * (.36 - y) ** 2, y, z * (1 + .731 * y) + .23 * y * y]),
    curl: sculpt((x, y, z) => [x - .168 * Math.cos(6.1 * y), y, z + .097 * Math.sin(y * 6.1)]),
    // 侧剖面从后脑绕到面部开口，再沿内沿折回。正面不会有封口盖住眉眼。
    hood: new LatheGeometry([[0,-.5],[.102,-.492],[.212,-.451],[.313,-.398],[.402,-.315],[.46,-.21],
      [.494,-.087],[.501,.036],[.484,.157],[.449,.261],[.404,.342],[.37,.388],[.354,.398],[.339,.395],
      [.325,.38],[.322,.35],[.326,.308],[.355,.243],[.417,.08],[.398,-.127],[0,-.338]]
      .map(([x, y]) => new Vector2(x, y)), 48).rotateX(Math.PI / 2),
    arch: new TorusGeometry(.46, .04, 12, 36, Math.PI),
    bonnet: new LatheGeometry([[0,-.5],[.454,-.5],[.489,-.448],[.499,-.386],[.491,-.206],[.468,-.034],
      [.42,.151],[.344,.297],[.249,.405],[.131,.48],[0,.5]].map(([x, y]) => new Vector2(x, y)), 36),
    flared: new LatheGeometry([[0,-.5],[.39,-.5],[.47,-.47],[.496,-.4],[.486,-.29],[.34,.342],[.282,.451],[.193,.494],[0,.5]]
      .map(([x, y]) => new Vector2(x, y)), 32),
    roll: new LatheGeometry([[0,-.5],[.419,-.5],[.47,-.446],[.497,-.287],[.5,0],[.497,.287],[.47,.446],[.419,.5],[0,.5]]
      .map(([x, y]) => new Vector2(x, y)), 40),
  };
}
