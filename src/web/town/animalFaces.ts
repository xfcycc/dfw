import { blend, glassEyes, tint, type Depth, type Part, type Parts, type Section } from './animalParts';
import type { Pet } from './figureLooks';

const { abs, cos, exp, max, sin, PI } = Math;
const ink = '#432736', ivory = '#fff6da', soot = '#352b40';

/** 输入毛色与部件，塑出带口鼻起伏的头型。返回与网格一致的深度函数，供五官贴合。 */
function cheeks(p: Pet, head: Part): Depth {
  const { species: id, fur, bib } = p;
  const fox = id === 'red_fox' || id === 'fennec', dog = id === 'shiba' || id === 'beagle';
  const bear = id === 'giant_panda' || id === 'panda', frog = id === 'frog', tabby = id === 'orange_tabby';
  const bird = id === 'penguin' || id === 'owl' || id === 'puffin';
  const wide = id === 'otter' || id === 'british_shorthair' || id === 'marmot';
  const width = frog ? .402 : wide ? .401 : fox || id === 'bunny' ? .361 : bird ? .37 : .382;
  const top = frog ? .188 : bird ? .354 : wide ? .298 : .316, bottom = frog ? .269 : .292;
  const round = fox ? 2.11 : wide ? 2.51 : 2.35, taper = fox ? -.08 : wide ? .165 : .104;
  const nose = dog ? .074 : fox || id === 'dragon' ? .062 : bird || frog || id === 'whale' ? .006 : .039;
  const base = tint(bear ? bib : fur), light = tint(bib), dark = tint(bear ? fur : soot);
  const blush = tint(id === 'frog' ? '#ff8b68' : '#ff8981'), stripe = tint(tabby ? '#c45a1c' : '#546887');
  const plum = tint('#9e5c94');
  const back = tint(id === 'beagle' ? '#86442c' : id === 'dragon' ? '#c5332b' : '#fcae43');
  const cheekY = frog ? -.037 : bird ? -.115 : -.137;
  /** 输入高度，返回该截面的缩放。 */
  function radius(y: number): number {
    return max(.000001, 1 - abs(y / (y > 0 ? top : bottom)) ** round) ** (1 / round);
  }
  /** 输入横坐标和高度，返回嘴边与鼻梁的鼓起量。 */
  function muzzle(x: number, y: number): number {
    return nose * exp(-((x / (dog ? .135 : .115)) ** 2 + ((y + .109) / .089) ** 2));
  }
  /** 输入脸部坐标，返回朝镜头方向的表面位置。 */
  function depth(x: number, y: number): number {
    const r = radius(y), a = width * r * (1 - taper * y);
    return .316 * r * max(0, 1 - abs(x / a) ** 2.34) ** (1 / 2.34) + muzzle(x, y);
  }
  // 花纹写进曲面顶点，沿侧面接到后脑。高光、眼皮和嘴角单独按同一个曲面定位。
  head.surface(144, head.compact ? 48 : 80, (angle, v) => {
    // 将更多经纬线放在正面与眼周，保留花纹的平滑边界，后脑不必等密度细分。
    const u = angle - .386 * sin(angle), latitude = PI * (v - .5);
    const h = latitude - .144 * sin(2 * latitude), y = (h > 0 ? top : bottom) * sin(h), r = radius(y);
    const x = width * r * (1 - taper * y) * Math.sign(sin(u)) * abs(sin(u)) ** (2 / 2.34);
    const z = .316 * r * Math.sign(cos(u)) * abs(cos(u)) ** (2 / 2.34);
    const a = abs(x), front = blend(z - .058, .096), c = base.clone();
    // 从眼周到下颌连续过渡，避免侧看时出现一片独立的白色面具。
    let mask = 0;
    if (bird) {
      const disk = 1 - ((a - .137) / (id === 'owl' ? .203 : .18)) ** 2 - ((y + .044) / .213) ** 2;
      mask = blend(max(disk, (-.053 - y - 1.68 * x * x) * 12), .31);
      if (id === 'owl') c.lerp(plum, front * blend(disk + .282, .26));
    } else if (bear) {
      const patch = 1 - ((a - .157 + (y + .041) * (id === 'panda' ? .17 : .36)) / .132) ** 2 - ((y + .048) / (id === 'panda' ? .129 : .157)) ** 2;
      c.lerp(dark, front * blend(patch, .39));
    } else if (id === 'cow_cat') {
      const patch = 1 - ((x - .232 + y * .26) / .201) ** 2 - ((y - .081) / .258) ** 2;
      c.lerp(dark, max(blend(patch, .22) * blend(z + .085, .084), blend(1 - ((x + .183) / .132) ** 2 - ((y - .048) / .171) ** 2, .3) * blend(-z - .1, .06)));
    } else if (dog || fox) {
      const slope = (fox ? 1.45 : .68) * x * x;
      mask = blend(-.131 + .109 * exp(-((a / .114) ** 2)) + slope - y, .042);
      if (id === 'beagle') {
        c.lerp(back, blend(.167 - abs(x + .194), .046) * blend(y + .147, .041));
        mask = max(mask, blend(.046 + .032 * cos(15 * y) - abs(x + .013 * sin(y * 18)), .033));
      }
    } else if (frog || id === 'whale') {
      mask = blend(-.109 + (frog ? .72 : .39) * x * x - y, .048);
      c.lerp(light, .78 * mask * (1 - front));
    } else if (id === 'dragon') {
      mask = blend(-.142 + .07 * exp(-((a / .14) ** 2)) - y, .031);
      c.lerp(back, blend(-z - .14, .27));
    } else if (id === 'otter' || id === 'marmot' || tabby || id === 'british_shorthair') {
      mask = blend(1 - (x / (id === 'otter' ? .261 : .206)) ** 2 - ((y + .171) / .129) ** 2, .42);
    }
    c.lerp(light, mask * front);
    if (tabby || id === 'british_shorthair') {
      const bands = max(.031 - a + y * .027, .029 - abs(a - .11 - .067 * y));
      const temples = templeStripes(a, y, z);
      c.lerp(stripe, max(blend(bands, .037) * blend(y - (a < .06 ? .129 : .166), .057), temples));
    }
    const blushX = frog ? .265 : wide ? .269 : .249;
    c.lerp(blush, .74 * front * exp(-(((a - blushX) / .066) ** 2 + ((y - cheekY) / .042) ** 2)));
    return [x, y, z > 0 ? z + muzzle(x, y) : z, c.multiplyScalar(.81 + .19 * blend(y + .157, .26))];
  });
  return depth;
}

/** 输入横距、头高和前后位置，返回猫咪太阳穴两条向后收尖的斑纹浓度。 */
function templeStripes(a: number, y: number, z: number): number {
  return blend(a - .295, .058) * blend(z + .16, .137)
    * blend(.019 - abs(abs(y + .023) - .047 + .052 * z), .029);
}

/** 输入动物与关节，塑出各自的目光、眼眶和眉形，返回眨眼高度。 */
function eyesOf(p: Pet, { head, eyes, lids }: Parts, depth: Depth): number {
  const { species: id, iris, glint } = p;
  const owl = id === 'owl', frog = id === 'frog', fox = id === 'red_fox';
  const wide = id === 'otter' || id === 'british_shorthair', panda = id === 'panda' || id === 'giant_panda';
  const y = frog ? .146 : owl ? -.022 : id === 'whale' ? -.019 : -.049;
  const gap = frog ? .182 : wide || owl ? .166 : id === 'bunny' ? .145 : .155;
  const dark = panda || id === 'cow_cat';
  const width = owl ? 1.14 : panda ? .926 : id === 'dragon' ? .92 : 1;
  const height = owl ? 1.12 : fox || id === 'orange_tabby' ? .855 : wide || id === 'shiba' ? .937 : id === 'bunny' ? 1.126 : 1;
  const slant = fox || id === 'dragon' ? .155 : id === 'orange_tabby' || id === 'beagle' ? -.098 : 0;
  const glance = id === 'cow_cat' || id === 'otter' ? .01 : fox ? -.009 : 0;
  /** 输入眼球平面坐标，返回蛙眼外壳或普通面庞的深度。 */
  function socket(x: number, v: number): number {
    return frog ? .209 + .163 * Math.sqrt(max(0, 1 - ((abs(x) - gap) / .152) ** 2 - ((v - y) / .161) ** 2)) : depth(x, v);
  }
  for (const s of [-1, 1]) {
    const x = gap * s;
    if (frog) {
      head.oval(p.fur, [x, y, .209], [.152, .161, .163]);
      head.surface(40, 8, (u, r) => {
        const a = x + .117 * cos(u) * r, b = y - .12 * sin(u) * r;
        return [a, b, socket(a, b) + .0009, tint('#fff8ce')];
      });
    }
    if (id === 'penguin' || id === 'bee' || panda) continue;
    const pale = id === 'shiba' || fox || id === 'dragon';
    const by = frog ? .27 + s * .012 : (owl || id === 'whale' ? .122 : .092) + (id === 'cow_cat' || owl ? .013 * s : 0);
    const size = owl ? .084 : pale ? .05 : .035;
    const soft = id === 'bunny' || id === 'orange_tabby' || id === 'marmot' || id === 'whale';
    const slope = owl ? .023 + s * .009 : frog ? .015 : id === 'beagle' ? -.016 : soft ? -.003 : .011;
    const shade = pale ? ivory : frog ? '#49852e' : owl ? '#823b69' : id === 'british_shorthair' ? '#465476' : '#94504c';
    head.surface(24, 4, (u, r) => {
      const a = x + size * cos(u) * r, b = by + (slope * s * cos(u) - (pale || owl ? .022 : .011) * sin(u)) * r
        + (soft ? .008 * (1 - (cos(u) * r) ** 2) : 0);
      return [a, b, socket(a, b) + .0025 + .004 * (1 - r * r), tint(shade)];
    });
  }
  glassEyes(eyes, lids, socket, { y, gap, iris, glint, width, height, slant, glance,
    liner: dark ? '#6e4a55' : undefined, oddEye: id === 'cow_cat' ? '#dd7d22' : undefined,
    lashes: fox || id === 'bunny' || id === 'fennec' || id === 'cow_cat' });
  return y;
}

/** 输入动物、头和脸部深度，沿口鼻曲面装配嘴角、舌头、虎牙和须根，无返回值。 */
function muzzle(p: Pet, head: Part, depth: Depth): void {
  const { species: id } = p;
  const cat = id === 'orange_tabby' || id === 'cow_cat' || id === 'british_shorthair';
  const dog = id === 'beagle' || id === 'shiba', fox = id === 'red_fox';
  /** 输入脸上坐标、笔触粗细和表面高度，返回贴合曲面的控制点。 */
  const point = (x: number, y: number, r: number, dz = .005): Section => [x, y, depth(x, y) + dz, r];
  if (id === 'owl' || id === 'penguin' || id === 'puffin') {
    const big = id === 'puffin';
    head.oval('#bc4a23', [0, -.115, .314], [big ? .08 : .052, .036, big ? .082 : .045]);
    head.sweep(big ? '#fe6a25' : '#ffad21', [[0, -.033, .304, 0], [0, -.066, .319, big ? .085 : .054, .042],
      [0, -.098, big ? .365 : .342, big ? .067 : .044, .037], [0, id === 'owl' ? -.151 : -.121, big ? .427 : .382, 0]]);
    if (big) {
      head.oval('#ffbb29', [0, -.067, .327], [.087, .046, .047]);
      head.oval('#496180', [0, -.065, .331], [.06, .039, .049]);
      for (const s of [-1, 1]) head.oval(ink, [.028 * s, -.069, .375], [.006, .012, .005]);
    }
    return;
  }
  if (id === 'frog' || id === 'bee' || id === 'whale') {
    const width = id === 'frog' ? .173 : id === 'whale' ? .066 : .052;
    const y = id === 'frog' ? -.052 : -.122;
    head.sweep(id === 'frog' ? '#41622d' : ink, [point(-width, y + .027, 0), point(-width * .69, y, .008),
      point(0, y - .014, .007), point(width * .71, y + .002, .008), point(width, y + .041, 0)]);
    if (id === 'frog') for (const s of [-1, 1]) head.oval('#438532', [s * .024, .018, depth(.024, .018)], [.008, .013, .007]);
    return;
  }
  const bunny = id === 'bunny', dragon = id === 'dragon';
  const noseY = bunny ? -.071 : -.085, width = cat || bunny ? .029 : dog ? .051 : fox ? .034 : .041;
  if (dragon) {
    head.oval('#ffb062', [0, -.097, .348], [.082, .046, .046]);
    for (const s of [-1, 1]) head.oval('#903c35', [s * .036, -.087, .388], [.011, .008, .006], [0, 0, s * .48]);
  } else {
    const shade = bunny || cat && id !== 'british_shorthair' ? '#de6572' : dog ? '#382533' : '#532e35';
    head.oval(shade, [0, noseY, depth(0, noseY) + .006], [width, width * .673, width * .555]);
    head.oval('#ffe5ce', [-width * .29, noseY + width * .21, depth(0, noseY) + width * .52 + .006], [width * .25, .004, .004]);
  }
  const smile = dog || dragon || id === 'marmot' || id === 'cow_cat' || id === 'panda' || bunny;
  const w = dog ? .066 : dragon ? .074 : bunny ? .031 : .043;
  const lip = dragon ? -.141 : dog ? -.127 : bunny ? -.097 : -.113;
  if (smile) {
    head.surface(36, 12, (u, r) => {
      const x = w * cos(u) * r, y = lip - w * (.75 + .74 * sin(u) * r - .43 * (x / w) ** 2);
      return [x, y, depth(x, y) + .003, tint('#602337').lerp(tint('#ff8589'), blend(lip - y - .91 * w - x * x * 6, .009))];
    });
    if (dog) head.oval('#ff8089', [0, -.19, depth(0, -.19) + .008], [.037, .039, .017], [.69, 0, 0]);
    if (bunny || id === 'marmot') {
      const tooth = bunny ? .009 : .016;
      for (const s of [-1, 1]) head.oval(ivory, [s * tooth, lip - .018, depth(tooth, lip - .018) + .008],
        [tooth * .954, tooth * 1.09, .008], [.16, 0, 0], .56);
    }
    if (id === 'cow_cat' || dragon) {
      for (const s of dragon ? [-1, 1] : [1]) head.sweep(ivory, [point(s * w * .641, lip - .006, .011, .01),
        point(s * w * .629, lip - .023, .01, .012), point(s * w * .51, lip - .041, 0, .011)]);
    }
  }
  for (const s of [-1, 1]) {
    const lift = fox && s === 1 ? .035 : .008;
    head.sweep(ink, [point(0, lip + .003, .005), point(s * w * .61, lip - .008, .0065),
      point(s * w * 1.22, lip - .002, .0055), point(s * w * 1.64, lip + lift, 0)]);
    if (cat || id === 'otter') {
      const whisker = id === 'british_shorthair' ? ivory : '#854739';
      for (let i = 0; i < 2; i++) {
        const y = -.124 - i * .034;
        head.sweep(whisker, [point(s * .221, y, 0), point(s * .266, y + .006, .0048),
          point(s * .309, y + .013 - i * .022, .004, .015), [s * .377, y + .025 - i * .045, .181, 0]]);
      }
    } else if (dog || id === 'marmot') {
      for (let i = 0; i < 3; i++) {
        const x = .089 + .018 * i, y = -.129 - (i % 2) * .018;
        head.oval('#c8805a', [x * s, y, depth(x, y)], [.006, .006, .006]);
      }
    }
  }
}

/** 输入动物与关节，装配脸颊、口鼻与面部点彩，返回眨眼中心。 */
export function animalFace(p: Pet, parts: Parts): number {
  const { head } = parts, z = cheeks(p, head);
  const eyeY = eyesOf(p, parts, z);
  muzzle(p, head, z);
  for (const s of [-1, 1]) {
    for (const j of [-1, 1]) {
      const x = .249 + j * .016, y = (p.species === 'frog' ? -.037 : -.137) + j * .003;
      head.oval('#fff6d9', [s * x, y, z(x, y) + .002], [.007, .006, .005]);
    }
  }
  return eyeY;
}
