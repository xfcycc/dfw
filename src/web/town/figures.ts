import { Box3, Color, Group, SRGBColorSpace, type Material } from 'three';
import { Models, type primitives } from './models';
import { figureLook, type Person } from './figureLooks';
import type { FigureId } from './figurePool';
import { headwear } from './headwear';
import { animal, gestures } from './animals';
import { complexion, expression, face } from './toyFace';

const cream = '#fff3d9', gold = '#ffbe2d', ink = '#2c273e';
type Pose = 'showcase' | 'free' | 'bound' | 'rest' | 'jailed';

/** 输入基色和亮度差，返回同色系的发梢高光或发根暗色。 */
function tint(color: string, light: number): string {
  const c = new Color(color);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  return '#' + c.setHSL(h, s, l + light, SRGBColorSpace).getHexString();
}

/** 输入头部和发型，沿着头皮铺出后发、鬓角、额发和翘起的发梢，无返回值。 */
function hair(head: Models, p: Person): void {
  const { hair: base, cut, hat } = p;
  if (cut === 'bald') return;
  const dark = tint(base, -.065), light = tint(base, .066);
  const helmet = hat === 'space';
  const bound = hat === 'band' || hat === 'mask' || hat === 'stripe' || hat === 'visor';
  const covered = helmet || ['witch', 'cap', 'detective', 'sailor', 'chef', 'beanie', 'pom', 'pilot', 'pirate', 'beret', 'sun'].includes(hat);
  const cropped = cut === 'fade' || cut === 'crop' || cut === 'mohawk';
  const long = cut === 'long' || cut === 'waves', curls = cut === 'curls' || cut === 'waves';
  const bob = cut === 'bob' || cut === 'curls', twin = cut === 'pigtails' || cut === 'buns';
  if (!helmet) {
    head.add('orb', dark, 0, covered ? .001 : .035, -.096, .743, covered ? .491 : .614, .523);
    head.add('orb', base, 0, covered ? .113 : .172, -.012, .696, covered ? .228 : .386, .572);
    // 包住后脑的发束从头顶往两侧散开，长发收梢，短发露出耳朵。
    for (let i = -3; i <= 3; i++) {
      const a = i * .421, end = long ? -.441 : bob ? -.295 : cropped ? -.117 : -.208;
      head.add(long || bob ? 'curl' : 'orb', i % 2 ? dark : base, .259 * Math.sin(a), (.252 + end) / 2,
        -.083 - .176 * Math.cos(a), .244, .292 - end, .214, -.103, -a, i * .057);
    }
  }
  for (const s of [-1, 1]) {
    if (!helmet && hat !== 'elf') {
      head.add('orb', complexion(p), s * .334, -.046, .013, .116, .131, .103);
      head.add('orb', '#ec997d', s * .342, -.049, .055, .051, .066, .031);
    }
    if (helmet) continue;
    if (long || bob) {
      head.add('lock', base, s * .294, -.037, .088, .14, .46, .179, -.292, s > 0 ? Math.PI : 0, s * .134);
      if (curls) for (let i = 0; i < 3; i++) {
        head.add('orb', i === 1 ? dark : base, s * (.304 + i * .019), .02 - i * .125, .083 - i * .064, .203, .24, .206);
        head.add('orb', light, s * (.337 + i * .02), .056 - i * .123, .164 - i * .064, .055, .063, .034, 0, 0, -.391 * s);
      }
    } else {
      head.add('lock', base, s * .303, bound ? .045 : .076, bound ? .091 : .113, .133, cropped ? .167 : .256, .179, -.093, s > 0 ? 0 : Math.PI, .087 * s);
    }
    if (twin) {
      head.add('orb', p.trim, s * .311, .166, -.075, .181, .188, .177);
      head.add('orb', base, s * .37, .201, -.121, .236, .249, .234);
      head.add('orb', light, s * .373, .239, -.044, .123, .112, .083);
      if (cut === 'pigtails') {
        head.add('curl', base, s * .379, -.046, -.168, .202, .538, .194, .189, s > 0 ? Math.PI : 0, s * .059);
        head.add('lock', dark, s * .398, -.134, -.182, .159, .389, .197, .214, s > 0 ? 0 : Math.PI, s * .154);
      }
    }
    if (!covered && (cut === 'tuft' || cut === 'quiff')) {
      head.add('petal', base, s * .243, .199, -.018, .193, .332, .219, -.39, 0, -.853 * s);
    }
  }
  if (cut === 'braid') {
    for (let i = 0; i < 7; i++) head.add('orb', i % 2 ? base : light, -.284 - .053 * (i % 2),
      .086 - i * .076, -.214 + i * .046, .146, .166, .151, 0, 0, i % 2 ? .443 : -.443);
    head.add('orb', p.trim, -.298, -.423, .083, .141, .084, .123);
    head.add('petal', base, -.287, -.495, .101, .11, .157, .104, 0, 0, 2.78);
  }
  if (cut === 'bun' || cut === 'ponytail') {
    const high = cut === 'bun';
    head.add('orb', p.trim, 0, high ? .29 : .191, -.223, .252, .132, .204);
    head.add('orb', base, 0, high ? .387 : .183, -.245, .303, .271, .293);
    if (high) head.add('roll', p.trim, 0, .321, -.245, .289, .042, .272);
    else {
      head.add('curl', base, 0, -.045, -.372, .263, .571, .242, .191);
      head.add('lock', light, .041, -.087, -.432, .109, .477, .154, .236);
      head.add('orb', p.trim, 0, .132, -.357, .244, .088, .198);
    }
  }

  // 刘海沿前额弧线贴合，左右分缝和梢向由发型决定。
  const swept = cut === 'swept' || cut === 'quiff' || cut === 'bun' || cut === 'braid';
  for (let i = -2; i <= 2; i++) {
    const side = i < (swept ? 1 : 0) ? -1 : 1, a = i * .384;
    const y = covered ? .145 - .01 * Math.abs(i) : .185 - .015 * Math.abs(i) + (swept ? -.019 * i : .011 * (i % 2));
    const angle = swept ? (i < 2 ? -.632 : .313) : i * .134;
    head.add('lock', i === -1 ? light : base, (helmet ? .277 : bound ? .342 : .361) * Math.sin(a), y, (bound ? .209 : .239) * Math.cos(a),
      cropped ? .146 : .169, covered ? .148 : cropped ? .137 : i === 0 ? .234 : .207,
      .144, -.189, (side > 0 ? Math.PI : 0) + a * .45, angle);
  }
  if (cut === 'mohawk') {
    for (let i = -2; i <= 2; i++) head.add('petal', i === -1 ? p.trim : base, 0, .338 + .019 * i, .092 * i, .174, .282, .141, -.474);
  } else if (!covered && (cut === 'tuft' || cut === 'quiff')) {
    for (let i = -1; i <= 1; i++) head.add('petal', i === 1 ? light : base, .114 * i, .303, .057,
      .197, i === 0 ? .308 : .232, .199, -.395, 0, cut === 'quiff' ? -.888 : -.61 * i - .264);
  }
}

/** 输入上身、手臂、鞋底、服装与席位色，制作短身公仔的衣料、领口和袖口，无返回值。 */
function clothes(body: Models, arm: Models, stand: Models, p: Person, seat: string): void {
  const { coat, fabric, trim, hat } = p, shade = tint(fabric, -.078);
  const skirt = coat === 'dress' || coat === 'robe' || coat === 'mermaid';
  const formal = coat === 'suit' || coat === 'jacket' || coat === 'vest';
  const sleeve = coat === 'vest' || coat === 'overalls' ? cream : fabric;
  body.add('pear', fabric, 0, .324, 0, .396, .357, .318);
  body.add('orb', trim, 0, .426, .013, .404, .131, .366);
  arm.add('orb', sleeve, .044, -.06, 0, .143, .216, .172, -.15, 0, .43);
  arm.add('orb', trim, .076, -.122, .024, .135, .067, .158, -.19, 0, .419);
  arm.add('orb', coat === 'flight' ? cream : complexion(p), .083, -.161, .049, .125, .122, .132);
  arm.add('orb', seat, .11, -.046, .012, .031, .052, .052, 0, 0, .43);
  if (skirt) {
    body.add('flared', fabric, 0, .273, 0, .469, .155, .394);
    body.add('roll', shade, 0, .218, 0, .473, .039, .402);
    body.add('roll', trim, 0, .301, 0, .408, .046, .344);
  } else {
    body.add('orb', shade, 0, .208, 0, .349, .113, .288);
  }
  for (const s of [-1, 1]) {
    stand.add('orb', shade, s * .102, .159, .071, .184, .132, .242);
    stand.add('orb', trim, s * .101, .164, .18, .096, .035, .043, .118);
    if (formal && hat !== 'chef') {
      body.add('petal', cream, s * .042, .37, .155, .108, .144, .053, .12, 0, -.472 * s);
      body.add('orb', shade, s * .083, .345, .15, .045, .154, .041, 0, 0, -.67 * s);
    }
    if (hat === 'chef') {
      body.add('petal', trim, s * .034, .382, .168, .059, .116, .049, 0, 0, s * .52);
      for (const y of [.265, .316]) body.add('orb', ink, s * .077, y, .155, .031);
    }
    if (coat === 'cape') body.add('pear', shade, s * .135, .306, -.093, .267, .365, .237, .371, 0, .355 * s);
    if (coat === 'dress' || coat === 'sailor') body.add('orb', trim, .052 * s, .373, .173, .126, .085, .062, 0, 0, .303 * s);
    if (coat === 'sailor') body.add('orb', cream, .084 * s, .399, .138, .163, .062, .048, 0, 0, .41 * s);
    if (coat === 'overalls') {
      body.add('cushion', cream, .09 * s, .374, .139, .047, .142, .05, -.207, 0, .212 * s);
      body.add('orb', gold, .084 * s, .334, .162, .046);
    }
    if (coat === 'jersey') body.add('orb', trim, .117 * s, .339, .125, .048, .18, .041, -.076, 0, -.284 * s);
    if (coat === 'hoodie') body.add('orb', cream, .068 * s, .357, .157, .02, .159, .031, 0, 0, s * .167);
    if (coat === 'flight') body.add('cushion', shade, s * .089, .29, .129, .089, .075, .09);
    if (coat === 'mermaid') {
      body.add('petal', '#5bd1d9', s * .207, .22, -.108, .174, .302, .091, .391, 0, -s * .905);
      body.add('orb', trim, s * .062, .377, .157, .129, .11, .082, 0, 0, .294 * s);
    }
  }
  if ((formal && hat !== 'chef') || coat === 'jersey') {
    body.add('petal', trim, 0, .336, .168, .056, .184, .044, 0, 0, Math.PI);
    for (const y of [.247, .29]) body.add('orb', gold, 0, y, .183, .031);
  } else if (coat === 'robe') {
    body.add('orb', trim, -.018, .36, .159, .238, .051, .031, 0, 0, .689);
    body.add('orb', cream, -.071, .385, .148, .118, .047, .04, 0, 0, -.604);
  } else if (coat === 'overalls' || coat === 'hoodie') {
    body.add('cushion', shade, 0, .272, .141, .194, .102, .069);
    body.add('orb', trim, 0, .306, .171, .147, .021, .019);
  } else {
    body.add('orb', hat === 'chef' ? '#bf2432' : gold, 0, .381, .199, .071);
    if (hat === 'witch' || hat === 'elf') body.add('orb', hat === 'witch' ? '#f581bc' : '#68dc91', 0, .381, .226, .052);
    if (hat === 'space') body.add('cushion', trim, 0, .314, .165, .127, .087, .041);
  }
  if (hat === 'goggles' || hat === 'space' || hat === 'jet') {
    body.add('cushion', hat === 'goggles' ? '#a0542f' : shade, 0, .301, -.174, .312, .239, .173);
    body.add('cushion', hat === 'goggles' ? '#d68b40' : cream, 0, .335, -.244, .32, .121, .086);
    body.add('orb', gold, 0, .305, -.285, .062, .072, .031);
  }
}

/** 输入机型、头脸、机身、棋托、手臂和席位色，装配天线机或花盆机。屏幕表情随眼睑活动，无返回值。 */
function machine(garden: boolean, head: Models, eyes: Models, body: Models, stand: Models, arm: Models, seat: string): void {
  const shell = garden ? '#65c892' : '#fff4df', trim = garden ? '#dd7343' : '#ff9222';
  const led = garden ? '#ffe474' : '#39f8f3', frame = garden ? '#264c42' : '#25435d';
  head.add('cushion', shell, 0, .014, 0, .689, .554, .553);
  head.add('cushion', frame, 0, -.007, .196, .617, .416, .194);
  head.add('cushion', '#142335', 0, -.01, .228, .557, .377, .163);
  head.add('orb', '#507187', -.091, .112, .29, .123, .014, .019, -.36, -.056);
  body.add('roll', frame, 0, .428, 0, .223, .143, .212);
  body.add('roll', trim, 0, .435, 0, .246, .04, .235);
  body.add('roll', frame, 0, .2, 0, .285, .084, .187);
  body.add('cushion', frame, 0, .291, 0, .313, .239, .274);
  body.add('cushion', shell, 0, .333, 0, .369, .177, .31);
  body.add('cushion', trim, 0, .213, 0, .368, .052, .306);
  body.add('roll', seat, -.079, .336, .162, .103, .051, .103, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    body.add('cushion', i === 2 ? trim : led, .039, .303 + .035 * i, .157, .114, .023, .027);
    head.add('cushion', frame, .086 * (i - 1), 0, -.273, .039, .114, .022);
  }
  arm.add('cushion', shell, .062, -.032, 0, .143, .154, .179);
  arm.add('roll', trim, .132, -.032, 0, .095, .023, .095, 0, 0, -Math.PI / 2);
  arm.add('drum', frame, .068, -.124, 0, .097, .111);
  arm.add('cushion', shell, .068, -.177, .013, .132, .083, .13);
  for (const s of [-1, 1]) {
    head.add('roll', trim, .321 * s, .009, -.026, .228, .089, .228, 0, 0, -s * Math.PI / 2);
    head.add('roll', shell, .369 * s, .009, -.026, .156, .033, .156, 0, 0, -s * Math.PI / 2);
    stand.add('cushion', frame, s * .106, .153, .062, .176, .124, .227);
    stand.add('cushion', shell, s * .106, .163, .147, .173, .068, .069);
    if (garden || s === 1) eyes.add('cushion', led, s * .117, 0, .308, .053, .105, .022);
    else for (const i of [-1, 1]) eyes.add('cushion', led, -.117 + i * .022, 0, .308, .066, .023, .026, 0, 0, -.604 * i);
    head.add('cushion', led, s * .025, -.058, .308, .062, .019, .019, 0, 0, .38 * s);
  }
  if (garden) {
    head.add('cushion', trim, 0, .269, -.009, .583, .105, .417);
    head.add('cushion', '#803e35', 0, .323, -.006, .489, .027, .313);
    for (const s of [-1, 1]) head.add('petal', s === 1 ? '#87d13d' : '#3a9a51', .09 * s, .379, -.008, .138, .261, .12, 0, 0, -.933 * s);
    head.add('cushion', '#ff7365', .01, .466, .019, .131, .146, .133, 0, 0, -.228);
    head.add('roll', gold, .011, .464, .092, .069, .023, .069, Math.PI / 2);
  } else {
    head.add('roll', trim, 0, .293, 0, .149, .069);
    head.add('drum', frame, 0, .339, 0, .042, .121);
    head.add('orb', gold, 0, .422, 0, .157);
    head.add('orb', cream, -.033, .448, .056, .042);
  }
}

/** 输入席位色、公仔标识、共享几何和材质及行动状态，返回公仔、活动关节和标记避让尺寸。 */
export function mascot(color: string, figureId: FigureId, shapes: ReturnType<typeof primitives>, material: Material, pose: Pose) {
  const showcase = pose === 'showcase', look = figureLook(figureId);
  const pet = look.kind === 'animal' ? look.species : '';
  const pawn = new Models(), head = new Models(), eyes = new Models(), sleeve = new Models(), stand = new Models();
  const lids = new Models();
  stand.add('roll', '#8d4c34', 0, .019, 0, .52, .038, .441);
  stand.add('roll', color, 0, .064, 0, .583, .086, .511);
  stand.add('roll', '#ffcc59', 0, .041, 0, .588, .021, .516);
  stand.add('roll', cream, 0, .107, 0, .449, .015, .372);
  let eyeHeight = .017;
  if (look.kind === 'machine') {
    machine(look.garden, head, eyes, pawn, stand, sleeve, color);
  } else if (look.kind === 'person') {
    eyeHeight = expression(eyes, lids, look, showcase);
    hair(head, look);
    clothes(pawn, sleeve, stand, look, color);
    headwear(head, look);
  }

  // 限制移动的效果附在棋子上。环绕躯干的藤条和锁扣随着朝向旋转，始终露出五官。
  if (pose === 'bound') {
    for (const side of [-1, 1]) {
      pawn.add('hoop', '#2672ed', 0, .277, 0, .823, .695, .436, Math.PI / 2, .298 * side);
      pawn.add('hoop', '#72edff', 0, .304, 0, .824, .722, .265, Math.PI / 2, .298 * side);
      pawn.add('petal', '#2972d9', side * .335, .386, .085, .114, .215, .134, -.45, 0, -.49 * side);
      pawn.add('petal', '#83faff', side * .303, .315, .18, .081, .16, .098, .43, 0, .56 * side);
    }
  } else if (pose === 'jailed') {
    pawn.add('hoop', ink, 0, .218, 0, .702, .68, .509, Math.PI / 2);
    pawn.add('hoop', ink, 0, .301, .31, .143, .144, .19);
    pawn.add('cushion', gold, 0, .193, .309, .224, .167, .087);
    pawn.add('drum', '#985038', 0, .196, .357, .049, .014, .049, Math.PI / 2);
  }
  // 眼睑、彩绘表面和头饰共用一个旋转中心，转头时一起运动。
  const pitch = (showcase ? -.175 : pet ? -.534 : -.4) - (pet === 'penguin' || pet === 'shiba' ? .111 : 0);
  const roll = pet === 'giant_panda' ? -.163 : pet === 'otter' ? .088 : pet === 'bunny' ? -.072 : pet === 'beagle' || pet === 'cow_cat' ? .087 : 0;
  const yaw = pet === 'red_fox' ? -.205 : pet === 'otter' ? .104 : 0;
  const model = stand.group(shapes, material, showcase);
  const torso = pawn.group(shapes, material, showcase);
  const skull = head.group(shapes, material, showcase);
  skull.position.y = .717;
  const open = eyes.group(shapes, material, false), closed = lids.group(shapes, material, false);
  skull.add(open, closed);
  if (look.kind === 'person') skull.add(face(look, shapes, showcase));
  const tail = new Group();
  tail.position.set(0, .253, -.133);
  const hand = sleeve.group(shapes, material, showcase), left = sleeve.group(shapes, material, showcase);
  left.scale.x = -1;
  if (look.kind === 'animal') {
    const parts = animal(look, shapes.cheek, material, showcase);
    skull.add(parts.head);
    open.add(parts.eyes);
    closed.add(parts.lids);
    eyeHeight = parts.eyeY;
    // 传送时整只公仔腾空旋转，双脚和躯干一起离开棋托。
    torso.add(parts.feet, parts.body);
    hand.add(parts.hand);
    left.add(parts.left);
    tail.add(parts.tail);
  }
  open.position.y = closed.position.y = eyeHeight;
  const gesture = pet ? gestures(pet, skull, hand, left, tail) : undefined;
  const seed = figureId.charCodeAt(0);
  /** 输入合眼程度，供待机、休息和事件共用。闭眼藏起瞳孔和高光，机器人则收窄灯带，无返回值。 */
  function squint(strength: number): void {
    const amount = pose === 'rest' ? 1 : Math.max(0, Math.min(1, strength));
    closed.visible = amount > .61 && look.kind !== 'machine';
    open.visible = !closed.visible;
    open.scale.y = 1 - .84 * amount;
  }
  /** 输入帧时间、跳跃高度、招手进度、动作占用、视线和棋盘仰角补偿，更新关节。时间为零时保持展示姿势，无返回值。 */
  function animate(now = 0, jump = 0, wave = 0, busy = false, pointer = 0, lean = 0): void {
    const t = now * .001, k = now && !busy && pose !== 'rest' ? 1 : 0;
    const blink = (t + model.id * .611) % (4.1 + seed % 8 * .12);
    const turn = .062 * Math.sin(t * 1.27 + seed) * k - pointer * .205;
    const nod = .023 * Math.sin(t * 2.45 + seed) * k + jump * .115;
    const tilt = .038 * Math.sin(t * 1.683 + seed) * k - wave * .16;
    skull.rotation.set(pitch + nod - (pet ? lean * .91 : 0), yaw + turn, roll + tilt, 'YXZ');
    if (tail.children.length) {
      tail.rotation.y = (.27 + jump * .38) * Math.sin(t * (pet === 'shiba' ? 7 : pet === 'beagle' ? 5.7 : 3.52) + seed) * k;
      tail.rotation.z = .114 * Math.cos(t * 3.21 + seed) * k;
    }
    hand.rotation.set(-jump * 1.77, 0, jump * .81 + wave * 1.96);
    left.rotation.set(jump * 1.77, 0, -jump * .81 - wave * .48);
    const doze = gesture?.(t, k, jump, wave, busy) ?? 0;
    squint(Math.max(doze, k * (1 - Math.abs(blink - 2) * 8.9)));
  }
  hand.position.set(.17, .385, .07);
  left.position.set(-.17, .385, .07);
  animate();
  // 只在换装时测量一次，不在帧循环中遍历网格。
  const bounds = new Box3().setFromObject(skull);
  const outline = { crown: pet ? bounds.max.y - skull.position.y : Math.max(.31, head.height()), half: Math.max(.36, -bounds.min.x, bounds.max.x) };
  if (pose === 'rest') {
    const sign = new Models(), x = outline.half + .067;
    for (const s of [-1, 1]) sign.add('cushion', ink, x, .217 + s * .063, 0, .146, .031, .037);
    sign.add('cushion', ink, x, .217, 0, .033, .17, .033, 0, 0, -.64);
    skull.add(sign.group(shapes, material, false));
    outline.half = x + .073;
  }
  torso.add(skull, hand, left, tail);
  // 腰轴与鞋面相连。转身、起跳和弯腰都保留每个部件的刚性，手牌仍从掌心飞出。
  const body = new Group(), waist = .184;
  torso.position.y = -waist;
  body.position.y = waist;
  body.add(torso);
  model.add(body);
  return { model, body, squint, hand, left, animate, waist, outline, height: bounds.max.y, hasWand: pet === 'cat' };
}
