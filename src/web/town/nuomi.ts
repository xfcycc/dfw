import type { Color, Group } from 'three';
import { Part, blend, tint, type Parts, type Point, type Section } from './animalParts';
import type { Pet } from './figureLooks';

const { sin, cos, abs, pow, max, exp, PI } = Math;
const night = '#241f37', shadow = '#18172a', velvet = '#503387', violet = '#7952b9';
const gold = '#ffb739', honey = '#ffda78', silk = '#ffeede', mint = '#6dffe0';
const eyeY = -.027;

/** 输入头部高度，返回当前水平截面的半宽和半深。下半脸略宽，额头向帽沿收拢。 */
function section(y: number): [number, number] {
  const h = y / (y > 0 ? .229 : .279);
  const radius = max(.00001, 1 - abs(h) ** 2.29) ** (1 / 2.29);
  return [.358 * radius * (1 - y * .396), .314 * radius];
}

/** 输入脸部坐标，返回口鼻的隆起量。 */
function snout(x: number, y: number): number {
  return .034 * exp(-((x / .104) ** 2 + ((y + .117) / .071) ** 2));
}

/** 输入脸部位置，返回五官共用的表面深度。 */
function depth(x: number, y: number): number {
  const [a, b] = section(y);
  return b * pow(max(0, 1 - abs(x / a) ** 2.25), 1 / 2.25) + snout(x, y);
}

/** 输入头部及毛色，沿下颌绘制白围脖与鼻梁的一缕白毛，再添鼻尖、笑纹和红晕，无返回值。 */
function face(head: Part, p: Pet): void {
  const coal = tint(shadow), fur = tint(p.fur), cream = tint(p.bib), blush = tint('#ff7687');
  // 沿鼻梁分配一对相邻纬线，用轮廓本身约束白毛的边缘。远景降面时不会糊成锯齿。
  const rows = head.compact ? 32 : 64;
  head.surface(head.compact ? 104 : 136, rows, (angle, v) => {
    const u = angle - .589 * sin(angle), q = Math.sign(sin(u)) * abs(sin(u)) ** (2 / 2.25);
    const front = blend(cos(u) - .217, .49);
    const white = .09 * exp(-((q / .588) ** 2)) + .167 * exp(-((abs(q + .012) / .17) ** 2.16));
    const edge = -.24 + white * front + .003 * q;
    const i = Math.round(v * rows) - rows / 4;
    const y = i <= 0 ? -.279 + (.276 + edge) * (1 + sin(2 * PI * i / rows))
      : edge + .003 + (.226 - edge) * sin(.5 * PI * (i - 1) / (.75 * rows - 1));
    const [a, b] = section(y);
    const x = a * q, z = b * Math.sign(cos(u)) * abs(cos(u)) ** (2 / 2.25);
    const c = coal.clone().lerp(fur, .295 + .48 * blend(.138 - abs(y + .04), .25));
    if (z > 0) {
      if (i <= 0) c.lerp(cream, front);
      c.lerp(blush, .403 * exp(-(((abs(x) - .236) / .045) ** 2 + ((y + .116) / .026) ** 2)));
    }
    return [x, y, z > 0 ? z + snout(x, y) : z, c.multiplyScalar(.79 + .21 * blend(y + .216, .122))];
  });
  head.oval('#e4747c', [0, -.091, depth(0, -.091) + .006], [.026, .016, .014]);
  head.oval('#ffdac6', [-.008, -.085, depth(0, -.091) + .019], [.006, .003, .002]);
  head.surface(28, 9, (u, t) => {
    const x = .03 * cos(u) * t, y = -.136 - .024 * sin(u) * t + 14 * x * x;
    return [x, y, depth(x, y) + .003, tint('#612336').lerp(tint('#ff8787'), blend(-y - .14, .006))];
  });
  for (const s of [-1, 1]) {
    /** 输入笑纹的半边坐标和粗细，返回贴紧嘴边的曲线截面。 */
    const lip = (x: number, y: number, r: number): Section => [s * x, y, depth(x, y) + .005, r];
    head.sweep('#502438', [lip(0, -.106, .004), lip(.021, -.119, .005), lip(.043, -.114, .004), lip(.055, -.104, 0)]);
    const x = s * .238, y = -.119;
    head.oval('#ff8893', [x, y, depth(x, y) + .001], [.026, .015, .004], [.439, s * .571, s * .32]);
    head.oval('#ffbfae', [x - .006, y + .004, depth(x - .006, y + .004) + .006], [.006, .003, .002]);
  }
}

/** 输入眼部关节和配色，绘制眼眶、翡翠色虹膜和弧形眼睑。沿曲面逐层抬高，侧看不露出分层，无返回值。 */
function eyes(eye: Part, lids: Part, p: Pet): void {
  const green = tint(p.iris), lime = tint(p.glint), top = tint('#0d4243'), ink = tint('#18132a');
  for (const s of [-1, 1]) {
    const x = s * .143;
    /** 输入偏移、双轴半径、层高和着色函数，嵌入一层圆润的玻璃眼，无返回值。 */
    function lens(dx: number, dy: number, w: number, h: number, lift: number, fill: string | ((y: number, r: number) => Color)): void {
      const rows = typeof fill === 'string' ? 5 : eye.compact ? 8 : 14;
      eye.surface(w < .027 ? 16 : 40, w < .027 ? 2 : rows, (u, r) => {
        const b = -sin(u) * r, px = x + dx + cos(u) * w * r;
        const y = dy + b * h + s * (px - x) * .046;
        // 所有颜色层沿同一层圆弧，转到侧面时高光依旧贴在眼球上。
        const dome = max(0, 1 - ((px - x) / .105) ** 2 - ((y - .006) / .104) ** 2);
        return [px, y, depth(px, y + eyeY) + .018 * dome + lift, typeof fill === 'string' ? tint(fill) : fill(b, r)];
      });
    }
    lens(0, .006, .105, .104, .002, '#151328');
    lens(0, -.001, .1, .099, .003, (b, r) => {
      const c = lime.clone().lerp(green, blend(b + .31, 1.132)).lerp(top, blend(b - .512, .856));
      return c.lerp(ink, .58 * blend(r - .964, .058));
    });
    lens(-s * .013, .009, .069, .079, .004, b => ink.clone().lerp(tint('#412b44'), .72 * blend(b - .537, .97)));
    lens(-.036, .049, .022, .023, .005, '#ffffff');
    lens(.026, .032, .007, .007, .005, '#effff8');
    lens(s * .053, -.055, .011, .006, .004, '#fffca1');
    /** 输入相对眼心的坐标及线宽，返回闭眼弧线上的点。 */
    const arc = (u: number, y: number, r: number): Section => [x + u, y, depth(x + u, eyeY + y) + .008, r];
    lids.sweep('#ffe7be', [arc(-.083, -.013, 0), arc(-.05, .015, .008), arc(0, .028, .009),
      arc(.05, .015, .008), arc(.083, -.013, 0)]);
  }
}

/** 输入部件、中心和大小，制作四尖圆角的金线星绣，无返回值。 */
function glint(part: Part, [x, y, z]: Point, size: number, color = honey): void {
  part.surface(24, part.compact ? 4 : 8, (u, v) => {
    const a = (v - .5) * PI, r = size * cos(a);
    return [x + .794 * r * sin(u) * abs(sin(u)) ** 1.35, y + r * cos(u) * abs(cos(u)) ** 1.35,
      z - .224 * size * sin(a), tint(color)];
  });
}

/** 输入头部，雕刻穿过帽沿的两只三角耳。耳背向后倾，正面为一圈包住内耳的绒边，无返回值。 */
function ears(head: Part): void {
  const rim: [number, number, string][] = [[0, .078, '#ff9a94'], [.39, .071, '#dd6979'], [.57, .061, '#a63e61'],
    [.635, .065, '#6e3956'], [.691, .08, night], [.793, .088, '#41344d'], [.932, .06, '#352c40'],
    [1, .002, night], [.91, -.058, night], [.64, -.096, '#30263e'], [0, -.114, '#30263e']];
  for (const s of [-1, 1]) {
    head.surface(44, rim.length - 1, (u, v) => {
      const [r, z, color] = rim[Math.round(v * (rim.length - 1))];
      const a = cos(u) * r, x = .107 * sin(u) * r * (1 - .549 * a);
      return [s * (.313 + .045 * a) + x, .219 + .137 * a, .073 + z - .039 * a - .23 * s * x, tint(color)];
    });
    head.sweep('#f89d9f', [[s * .266, .161, .178, 0], [s * .308, .207, .157, .013, .009], [s * .317, .246, .137, 0]]);
  }
}

/** 输入头部，制作软帽、织带、弯檐和垂在帽尖的铃铛，无返回值。 */
function hat(head: Part): void {
  // 从下表面翻过金色滚边到上表面。正面稍抬，左右两端错落起伏，避开俯视时的眼睛。
  const brim: [number, number, string][] = [
    [.13, -.019, night], [.293, -.024, night], [.406, -.022, '#362153'], [.449, -.014, '#4f3279'],
    [.46, -.007, '#9c6436'], [.462, 0, gold], [.459, .006, honey], [.455, .011, velvet],
    [.443, .018, violet], [.412, .019, '#6746a5'], [.356, .021, '#593a96'], [.3, .023, velvet], [.168, .018, night],
  ];
  head.surface(head.compact ? 72 : 80, brim.length - 1, (u, t) => {
    const [r, y, color] = brim[Math.round(t * (brim.length - 1))];
    const roll = .017 * sin(u + .38) + .024 * cos(2 * u + .6) + .013 * sin(3 * u - .3);
    return [r * sin(u), .145 + y + (r / .46) ** 2 * roll, .857 * r * cos(u) - .008, tint(color)];
  });
  // 帽身和绸带共用同一圈顶点。自下而上给出高度、横纵半径、横向偏移、倾角和颜色。
  const crown: [number, number, number, number, number, string][] = [
    [.116, .286, .254, 0, 0, night], [.178, .28, .247, -.004, 0, velvet],
    [.181, .286, .252, -.004, 0, '#932756'], [.186, .286, .252, -.004, 0, gold],
    [.19, .284, .251, -.004, 0, honey], [.193, .284, .25, -.004, 0, '#b72755'],
    [.221, .277, .246, -.006, 0, '#ec4861'], [.251, .268, .235, -.009, 0, '#dd3a66'],
    [.257, .265, .233, -.01, 0, '#c33059'], [.26, .264, .232, -.01, 0, honey],
    [.265, .262, .23, -.01, 0, gold], [.268, .256, .225, -.01, 0, '#462263'],
    [.278, .247, .217, -.011, 0, velvet], [.317, .221, .195, -.014, 0, '#6743a0'],
    [.358, .19, .17, -.016, 0, '#7049b1'], [.402, .156, .143, -.015, 0, violet],
    [.441, .124, .119, -.008, .103, violet], [.477, .098, .103, .009, .328, '#8055c1'],
    [.491, .088, .095, .02, .498, '#8459c8'], [.503, .079, .088, .034, .68, '#875ecd'],
    [.513, .072, .081, .05, .894, '#8c62cc'], [.52, .067, .074, .068, 1.12, '#8c62cc'],
    [.524, .062, .069, .086, 1.331, '#8860ca'], [.525, .057, .065, .103, 1.517, '#8560c8'],
    [.524, .052, .061, .121, 1.68, '#825bc1'], [.521, .047, .057, .138, 1.843, violet],
    [.516, .042, .053, .155, 1.959, violet], [.508, .038, .048, .171, 2.091, violet],
    [.498, .034, .043, .186, 2.227, '#754cad'], [.486, .03, .038, .199, 2.362, '#6e45a6'],
    [.458, .02, .026, .219, 2.603, '#684298'], [.43, .004, .006, .228, 2.991, velvet],
  ];
  head.surface(head.compact ? 52 : 64, crown.length - 1, (u, t) => {
    const [y, w, d, x, angle, color] = crown[Math.round(t * (crown.length - 1))];
    const side = w * sin(u);
    return [x + side * cos(angle), y - side * sin(angle), d * cos(u) - .013, tint(color, .91 + .09 * cos(u))];
  });
  // 正面宝石、两端压扣和帽身的几颗星分属不同曲面，绑在头部随它一起转动。
  head.mount([-.029, .225, .232], [-.332, -.078, -.026], () => {
    head.oval(gold, [0, 0, .012], [.065, .07, .022], [0, 0, 0], 1.36);
    head.oval('#12816f', [0, 0, .031], [.045, .052, .017], [0, 0, 0], 1.4);
    head.oval('#49e5bf', [0, .006, .045], [.034, .039, .008], [0, 0, 0], 1.36);
    head.oval('#ecfff3', [-.009, .016, .053], [.008, .009, .004]);
    for (const s of [-1, 1]) head.oval(honey, [s * .079, 0, -.007], [.011, .011, .009]);
  });
  head.mount([.027, .354, .158], [-.577, .203, -.146], () => glint(head, [0, 0, 0], .047));
  head.mount([-.083, .409, .112], [-.63, -.446, .31], () => glint(head, [0, 0, 0], .024, silk));
  head.mount([.119, .327, .136], [-.75, .622, .27], () => glint(head, [0, 0, 0], .02, silk));
  head.sweep(gold, [[.223, .453, -.013, .005], [.229, .425, -.013, .006], [.229, .403, -.013, .006]]);
  head.oval(gold, [.23, .39, -.013], [.034, .036, .034]);
  head.oval(honey, [.23, .388, -.013], [.036, .007, .036]);
  head.oval('#8b481c', [.23, .377, .018], [.005, .006, .004]);
  for (const s of [-1, 1]) {
    head.oval('#d33c66', [s * .056, .22, -.26], [.062, .048, .031], [0, 0, .26 * s]);
    head.sweep('#bd3058', [[0, .225, -.274, .011], [s * .04, .189, -.3, .022, .01],
      [s * .065, .17, -.331, .022, .01], [s * .077, .164, -.36, 0]]);
  }
  head.oval(gold, [0, .214, -.286], [.027, .029, .015]);
}

/** 输入身体和糯米的毛色，制作圆身、白胸毛和垂到背部的短斗篷，无返回值。 */
function cape(body: Part, p: Pet): void {
  body.oval(night, [0, .298, 0], [.184, .194, .153]);
  // 下缘绕过尾根，前襟向肩部提起。滚边与褶皱共面，避免背后、侧面露出身体。
  body.surface(body.compact ? 56 : 72, body.compact ? 18 : 36, (u, t) => {
    const front = cos(u), opening = max(0, front) ** 5, fold = cos(8 * u);
    const base = .295 + .023 * front + .085 * opening ** 3 + .009 * fold + .009 * sin(3 * u) ** 2;
    const r = .134 + (.109 - .043 * opening + .013 * fold) * (1 - t) ** .615;
    const c = tint(velvet).lerp(tint(violet), .58 - .234 * t + fold * .164);
    if (t <= .058) c.copy(tint('#ffe6aa'));
    else if (t < .121) c.copy(tint('#a782da'));
    return [r * sin(u), base + (.495 - base) * t, r * .884 * front - .008, c.multiplyScalar(.94 + .06 * fold)];
  });
  for (const s of [-1, 1]) {
    body.sweep(p.bib, [[0, .388, .141, .054, .032], [s * .035, .335, .157, .042, .032],
      [s * .043, .302, .165, .032, .018], [s * .082, .279, .162, 0]]);
  }
  body.sweep(p.bib, [[0, .4, .159, 0], [0, .331, .163, .061, .034],
    [0, .269, .164, .04, .021], [0, .228, .141, 0]]);
  for (const s of [-1, 1]) {
    body.sweep(p.trim, [[0, .401, .187, .016], [s * .053, .414, .165, .016], [s * .095, .418, .115, 0]]);
    body.oval(gold, [s * .085, .418, .141], [.013, .013, .009]);
  }
  body.oval('#bf6c24', [0, .394, .184], [.056, .053, .037]);
  body.oval(gold, [0, .397, .195], [.05, .049, .034]);
  body.oval(honey, [0, .393, .195], [.054, .009, .036]);
  body.oval('#994225', [0, .377, .225], [.008, .009, .005]);
  body.oval('#fff8c4', [-.013, .416, .225], [.009, .007, .003]);
  body.mount([0, .341, -.215], [-.368, PI, 0], () => glint(body, [0, 0, 0], .048));
}

/** 输入左腕部件和毛色，在杖柄外侧合拢爪尖，月牙与星珠随腕部运动，无返回值。 */
function moonWand(paw: Part, p: Pet): void {
  paw.oval(night, [.044, -.058, .015], [.057, .109, .062], [-.331, 0, .63]);
  paw.mount([.093, -.119, .063], [paw.compact ? .109 : .708, 0, -.695], () => {
    paw.oval(p.bib, [.006, 0, -.013], [.059, .06, .051]);
    for (const i of [-1, 0, 1]) paw.oval(p.bib, [.012, i * .028, .021 - .008 * abs(i)], [.041, .025, .028]);
    paw.oval(p.bib, [-.029, .018, .015], [.025, .031, .022]);
    paw.sweep('#8b504c', [[0, -.093, 0, 0], [0, -.073, 0, .015], [0, .107, 0, .013],
      [0, .155, 0, .019], [0, .169, 0, 0]]);
    paw.oval(gold, [0, -.076, 0], [.021, .021, .021]);
    paw.oval(gold, [0, .141, 0], [.027, .012, .026]);
    paw.oval('#0b9e9a', [0, .162, 0], [.023, .018, .023]);
    paw.sweep(honey, [[-.059, .284, 0, 0], [.002, .286, 0, .015, .013], [.044, .248, 0, .023, .019],
      [.037, .196, 0, .022, .021], [-.016, .17, 0, .017, .016], [-.071, .192, 0, 0]]);
    paw.surface(22, paw.compact ? 7 : 12, (u, t) => {
      const a = PI * (t - .5), r = .035 * cos(a);
      const c = tint('#1aaca1').lerp(tint(mint), blend(t - .427, .71)).lerp(tint('#fffbbd'), blend(t - .817, .37));
      return [r * sin(u) - .014, .229 + .035 * sin(a), r * cos(u) + .005, c.multiplyScalar(1.3)];
    });
    paw.oval('#ffffff', [-.006, .239, .037], [.011, .01, .005]);
  });
}

/** 输入动物颜色和关节部件，装配糯米并返回眨眼高度与带灯杖的左爪。 */
export function nuomi(p: Pet, { head, eyes: gaze, lids, arm, body, feet, tail }: Parts) {
  face(head, p);
  eyes(gaze, lids, p);
  ears(head);
  hat(head);
  cape(body, p);
  for (const s of [-1, 1]) {
    feet.oval(night, [s * .097, .199, .019], [.081, .087, .097]);
    feet.oval(p.bib, [s * .099, .156, .065], [.078, .048, .093]);
    for (const i of [-1, 0, 1]) feet.oval(p.bib, [s * .099 + .031 * i, .147, .138 - .011 * abs(i)], [.022, .026, .022]);
  }
  arm.oval(night, [.037, -.07, 0], [.056, .121, .064], [-.387, 0, .52]);
  arm.oval(p.bib, [.071, -.136, .049], [.061, .059, .065]);
  for (let i = -1; i <= 1; i++) arm.oval('#ffb0a4', [.07 + i * .024, -.119, .107 - .004 * abs(i)], [.009, .01, .006]);
  arm.oval('#f78c8f', [.07, -.15, .109], [.024, .019, .006]);
  const staff = new Part(head.compact);
  moonWand(staff, p);
  // 尾尖向上回钩，和正面挥动的肉垫错开。
  tail.sweep(t => tint(night).lerp(tint(p.bib), blend(t - .744, .037)), [[0, .013, 0, 0],
    [.099, -.019, -.091, .039], [.206, -.067, -.073, .04], [.323, -.064, -.022, .043],
    [.397, -.011, .011, .043], [.427, .073, .033, .041], [.413, .149, .048, .038],
    [.381, .186, .06, .035], [.356, .201, .066, .027], [.337, .206, .07, 0]]);
  return { eyeY, grip: staff.geometry() };
}

/** 输入四个活动关节，返回按时间、待机开关、跳跃高度和挥爪进度更新的小法师姿态。 */
export function magePose(head: Group, hand: Group, left: Group, tail: Group) {
  /** 输入时间、待机强度、跳跃高度和挥爪进度，更新姿态并返回额外闭眼幅度。 */
  return (time: number, k: number, jump: number, wave: number): number => {
    const t = time + head.id * .17, drift = sin(2.13 * t) * k;
    const lift = max(0, sin(1.18 * t)) ** 6 * k * (1 - wave);
    head.rotation.z += .043 - .091 * lift;
    left.rotation.set(-.708 - .096 * drift + jump * .203, .038 * drift, -.037 - lift * .18 - .087 * wave);
    hand.position.z = .07 + .101 * wave;
    hand.rotation.set(-.32 - jump * 1.64 - .175 * wave, -.216 * wave, .179 + .048 * drift + jump * .68 + wave * 1.287);
    tail.rotation.y *= .49;
    tail.rotation.z = -.083 + .069 * drift - wave * .087;
    return 0;
  };
}
