import { blend, glassEyes, tint, type Part, type Parts } from './animalParts';

const cream = '#fff2d6', dark = '#573035', mint = '#52d5b5';
const { abs, cos, exp, max, min, PI, sin } = Math;

// 下半脸比头顶宽，鼻尖附近略微鼓起。眼睛与嘴沿同一曲面贴合。
const eyeY = -.051;
/** 输入脸部高度，返回横截面的宽深半径。 */
function cheek(y: number): [number, number] {
  const t = y / (y > 0 ? .313 : .292);
  const r = max(.000001, 1 - abs(t) ** 2.42) ** (1 / 2.42);
  return [.382 * r * (1 - .109 * t), .316 * r * (1 - .076 * t)];
}

/** 输入面部位置，返回口鼻前突的距离。 */
function muzzle(x: number, y: number): number {
  return .046 * exp(-((x / .106) ** 2 + ((y + .118) / .079) ** 2));
}

/** 输入脸部正视坐标，返回这点的实际曲面深度。 */
function depth(x: number, y: number): number {
  const [a, b] = cheek(y);
  return b * max(0, 1 - abs(x / a) ** 2.34) ** (1 / 2.34) + muzzle(x, y);
}

/** 输入头部，塑造圆脸、奶油色面罩、两颊和小熊猫眼下的深色泪纹，无返回值。 */
function cheeks(head: Part): void {
  head.surface(128, head.compact ? 48 : 64, (u, v) => {
    const h = PI * (v - .5), y = (h > 0 ? .313 : .292) * sin(h);
    const [a, b] = cheek(y);
    const x = a * Math.sign(sin(u)) * abs(sin(u)) ** (2 / 2.34);
    const z = b * Math.sign(cos(u)) * abs(cos(u)) ** (2 / 2.34);
    const color = tint('#c84b29').lerp(tint('#ff9a44'), .15 + .77 * blend(y - .02, .53));
    if (z > 0) {
      const edge = -.122 + .086 * exp(-((x / .093) ** 2)) + .228 * (abs(x) / .383) ** 2;
      const bib = blend(edge - y, .042) * blend(z - .071, .083);
      const stripe = exp(-(((abs(x) - .16 + (y + .085) * .6) / .047) ** 2 + ((y + .089) / .091) ** 2));
      color.lerp(tint(cream), bib).lerp(tint('#e47d35'), .88 * blend(stripe - .38, .48));
      color.lerp(tint('#ff8b80'), .77 * exp(-(((abs(x) - .258) / .064) ** 2 + ((y + .137) / .043) ** 2)));
    }
    return [x, y, z > 0 ? z + muzzle(x, y) : z, color.multiplyScalar(.82 + .18 * blend(y + .203, .179))];
  });
}

/** 输入头部、睁眼和闭眼部件，绘制弧面眼球、暖色虹膜及笑脸，无返回值。 */
function face(head: Part, eyes: Part, lids: Part): void {
  glassEyes(eyes, lids, depth, { y: eyeY, gap: .156, iris: '#ae5226', glint: '#ffbd48', lashes: true });
  for (const s of [-1, 1]) {
    head.surface(24, 4, (u, r) => {
      const x = .163 * s + .057 * cos(u) * r, y = .103 + (.015 * s * cos(u) - .028 * sin(u)) * r;
      return [x, y, depth(x, y) + .0015 + .004 * (1 - r * r), tint(cream)];
    });
    for (const j of [-1, 1]) {
      const dx = .243 + j * .015, y = -.143 + j * .003;
      head.oval('#fff5d5', [s * dx, y, depth(dx, y) + .002], [.007, .006, .005]);
    }
  }
  head.oval('#542d32', [0, -.082, depth(0, -.082) + .004], [.04, .026, .021]);
  head.oval('#ffe5ce', [-.012, -.073, depth(0, -.082) + .023], [.01, .004, .003]);
  head.surface(36, 10, (u, r) => {
    const x = .044 * cos(u) * r, y = -.144 - .034 * sin(u) * r + .019 * (x / .044) ** 2;
    return [x, y, depth(x, y) + .003, tint('#602337').lerp(tint('#ff807d'), blend(-y - .149 - x * x * 8, .006))];
  });
  for (const s of [-1, 1]) {
    head.sweep('#692e30', [[0, -.111, depth(0, -.111) + .004, .004], [s * .028, -.12, depth(.028, -.12) + .004, .006],
      [s * .055, -.112, depth(.055, -.112) + .004, .005], [s * .067, -.102, depth(.067, -.102), 0]]);
  }
}

/** 输入头部，添加绒耳、颊侧毛束和一枚嫩叶发夹，无返回值。 */
function ears(head: Part): void {
  // 从耳心沿内凹、奶白滚边、耳背一气呵成，近景转动时内耳不会埋进另一层表面。
  const rim: [number, number, string][] = [
    [0, .049, '#ffb092'], [.32, .048, '#f48b77'], [.43, .047, '#cf655d'], [.46, .046, '#804346'],
    [.56, .051, dark], [.685, .062, '#75403b'], [.716, .074, '#ffdbad'], [.819, .078, cream],
    [.94, .055, cream], [1, .003, cream], [.94, -.052, cream], [.7, -.094, cream], [0, -.116, cream],
  ];
  for (const s of [-1, 1]) {
    head.surface(36, rim.length - 1, (u, v) => {
      const [r, z, color] = rim[Math.round(v * (rim.length - 1))];
      const h = cos(u) * r, across = .125 * sin(u) * r * (1 - .41 * h);
      return [s * (.278 + .054 * h) + across, .252 + .148 * h, z - .035 * h - across * s * .124, tint(color)];
    });
    head.sweep(cream, [[.273 * s, -.056, .115, 0], [.351 * s, -.089, .121, .053, .044],
      [.398 * s, -.086, .114, .025, .021], [.429 * s, -.063, .109, 0]]);
    head.sweep('#ffe4bc', [[.264 * s, -.098, .121, 0], [.341 * s, -.132, .124, .044, .032],
      [.391 * s, -.142, .105, 0]]);
  }
  for (const i of [-1, 0, 1]) {
    const x = i * .05, h = .371 - abs(i) * .026;
    head.sweep(i ? '#ee792d' : '#ffa446', [[x - .028, .269, .047, 0], [x, .306, .046, .042, .044],
      [x + .021, h - .017, .036, .023, .026], [x + .063, h, .017, 0]]);
  }
  head.sweep('#159579', [[.203, .194, .227, 0], [.264, .214, .203, .03, .019], [.324, .241, .174, 0]]);
  head.sweep(mint, [[.21, .197, .22, 0], [.195, .247, .204, .031, .021], [.155, .286, .171, 0]]);
  head.oval('#ffc539', [.209, .202, .217], [.032, .032, .029]);
}

/** 输入躯干、单侧手臂、脚和尾部，装配背包、围巾、爪垫和环尾，无返回值。 */
function outfit(body: Part, arm: Part, feet: Part, tail: Part): void {
  body.oval(dark, [0, .311, 0], [.188, .182, .158]);
  body.oval('#f1aa54', [0, .284, .062], [.156, .14, .112]);
  body.oval('#107d77', [0, .335, -.183], [.161, .136, .082], [0, 0, 0], .66);
  body.oval(mint, [0, .382, -.219], [.163, .076, .061], [0, 0, 0], .68);
  body.oval('#915035', [0, .314, -.271], [.034, .061, .014], [0, 0, 0], .61);
  body.oval('#ffca53', [0, .316, -.286], [.023, .023, .008]);
  body.oval('#228c80', [0, .403, .024], [.213, .064, .188]);
  body.oval(mint, [0, .418, .037], [.214, .057, .186]);
  for (const s of [-1, 1]) {
    body.oval('#269c90', [.129 * s, .318, .116], [.022, .118, .025], [.006, 0, -.149 * s]);
    body.oval('#ffda70', [.126 * s, .298, .14], [.017, .017, .007]);
    body.oval(mint, [.052 * s, .367, .206], [.06, .031, .022], [0, -.112 * s, -.426 * s]);
    feet.oval(dark, [.098 * s, .181, .051], [.089, .075, .119]);
    for (const j of [-1, 0, 1]) feet.oval('#9f5a42', [.098 * s + .036 * j, .158, .15 - .013 * abs(j)], [.019, .025, .021]);
  }
  body.oval('#eda429', [0, .35, .219], [.041, .045, .031]);
  body.oval('#905039', [0, .377, .22], [.046, .022, .035]);
  arm.oval(dark, [.041, -.078, .004], [.069, .122, .077], [-.41, 0, .437]);
  arm.oval('#633333', [.069, -.147, .058], [.071, .075, .074]);
  arm.oval('#ffac91', [.061, -.158, .124], [.034, .028, .01]);
  for (const i of [-1, 0, 1]) arm.oval('#ffc3a2', [.066 + i * .028, -.119 + .007 * abs(i), .124 - .005 * abs(i)], [.011, .012, .006]);
  // 环纹随尾巴一起弯曲，末端朝上卷。根部挂在腰后，脚落在原有棋托的白色顶面。
  tail.sweep(t => tint('#b84724').lerp(tint('#ffb65c'), blend(cos(t * PI * 8.7), .53)).lerp(tint(cream), blend(t - .797, .043)),
    [[0, .014, 0, 0], [-.073, -.008, -.092, .057], [-.181, -.028, -.142, .092],
      [-.296, -.003, -.121, .108], [-.372, .053, -.049, .117], [-.407, .114, .066, .101],
      [-.442, .188, .139, .074], [-.426, .272, .178, 0]], [0, 1, 0]);
}

/** 输入共享关节，装配栗团并返回眨眼高度。 */
export function redPanda({ head, eyes, lids, body, arm, feet, tail }: Parts): number {
  cheeks(head);
  face(head, eyes, lids);
  ears(head);
  outfit(body, arm, feet, tail);
  return eyeY;
}
