import type { Models } from './models';
import type { Person } from './figureLooks';

const cream = '#fff5de', gold = '#ffbe2d', ink = '#292439', coral = '#ea4155', sky = '#4bd6f4';
const front = Math.PI / 2;

/** 输入头部、中心坐标、花瓣色和尺寸，用五瓣嵌件和一颗独立的圆扣拼花，无返回值。 */
function flower(h: Models, x: number, y: number, z: number, color: string, size = 1): void {
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4;
    h.add('orb', color, x + Math.sin(a) * .064 * size, y + Math.cos(a) * .064 * size, z,
      .074 * size, .097 * size, .051 * size, 0, 0, -a);
  }
  h.add('roll', gold, x, y, z + .027 * size, .088 * size, .046 * size, .088 * size, front);
}

/** 输入头部、发结位置与缎带颜色，在发束上搭前后错层的蝴蝶结，无返回值。 */
function bow(h: Models, x: number, y: number, z: number, color: string): void {
  for (const s of [-1, 1]) {
    h.add('orb', color, x + .079 * s, y + .023, z, .124, .092, .063, 0, 0, .358 * s);
    h.add('cushion', color, x + .049 * s, y - .048, z - .012, .066, .127, .041, 0, 0, .46 * s);
  }
  h.add('orb', cream, x, y, z + .018, .077, .078, .069);
}

/** 输入头部与镜框色，拼装随脸转动的圆眼镜，眼睑单独眨动，无返回值。 */
function glasses(h: Models, color: string): void {
  for (const s of [-1, 1]) {
    h.add('hoop', color, s * .125, -.011, .319, .222, .218, .144, 0, .172 * s);
    h.add('orb', color, s * .276, .007, .188, .025, .026, .287, 0, -.385 * s);
    h.add('roll', gold, s * .229, .013, .305, .03, .019, .03, front);
  }
  h.add('cushion', color, 0, .009, .337, .067, .02, .023);
}

/** 输入头部与服装外观，沿颅顶制作头盔、帽檐、护目镜或发饰。所有部件固连于头部，无返回值。 */
export function headwear(h: Models, p: Person): void {
  const { hat, fabric, trim } = p;
  switch (hat) {
    case 'goggles':
    case 'swim': {
      const swim = hat === 'swim', rim = swim ? trim : gold;
      h.add('roll', ink, 0, .208, -.022, .728, .061, .688);
      h.add('cushion', ink, 0, .239, .305, .413, .045, .047);
      for (const s of [-1, 1]) {
        const x = s * .118;
        h.add('cushion', ink, .273 * s, .221, .196, .068, .056, .264, -.102, -.647 * s);
        h.add('roll', ink, x, .247, .276, .215, .117, .205, front);
        h.add('orb', swim ? '#168797' : '#245994', x, .247, .333, .18, .176, .052);
        h.add('hoop', rim, x, .247, .336, .213, .205, .247);
        h.add('orb', sky, x - .026, .269, .356, .029, .089, .009, 0, 0, -.606);
        h.add('orb', cream, x + .042, .216, .353, .019);
        h.add('roll', rim, .354 * s, .209, .039, .059, .028, .059, 0, 0, -s * front);
      }
      if (swim) {
        h.add('orb', trim, -.339, .116, .121, .054, .63, .061);
        h.add('orb', coral, -.339, .435, .121, .086, .065, .083);
      }
      return;
    }
    case 'witch':
      h.add('roll', '#482678', 0, .227, -.018, .879, .064, .813, 0, 0, -.03);
      h.add('roll', gold, 0, .228, -.018, .882, .014, .817, 0, 0, -.03);
      h.add('flared', fabric, 0, .325, -.023, .663, .178, .559);
      h.add('roll', '#ac54ad', 0, .296, -.023, .647, .076, .558);
      h.add('roll', trim, 0, .274, -.023, .657, .022, .566);
      // 三段帽尖的斜切面互相咬合，最后一段稍向下弯，末端挂小流苏。
      h.add('flared', '#573694', .023, .423, -.023, .409, .201, .351, 0, 0, -.281);
      h.add('flared', fabric, .114, .489, -.023, .213, .182, .191, 0, 0, -1.022);
      h.add('petal', '#583595', .234, .511, -.023, .146, .225, .144, 0, 0, -1.809);
      h.add('drum', gold, .326, .445, -.023, .033, .106);
      h.add('orb', '#ff9f25', .327, .388, -.023, .081, .087, .077);
      h.add('roll', gold, -.082, .325, .248, .14, .065, .14, front);
      h.add('roll', fabric, -.051, .341, .265, .111, .042, .111, front);
      return;
    case 'pirate':
      h.add('roll', '#c62e40', 0, .18, -.016, .744, .084, .692);
      h.add('cushion', ink, 0, .281, -.025, .721, .211, .622);
      for (const s of [-1, 1]) {
        h.add('cushion', ink, .181 * s, .306, .271, .448, .182, .137, 0, .285 * s, -.314 * s);
        h.add('cushion', gold, .195 * s, .377, .278, .431, .033, .145, 0, .285 * s, -.314 * s);
        h.add('cushion', ink, .254 * s, .294, -.056, .122, .153, .576, 0, .374 * s);
        h.add('petal', p.hair, .036 * s, -.074, .286, .038, .095, .037, 0, 0, -1.896 * s);
      }
      h.add('hoop', cream, 0, .39, .389, .065, .066, .126);
      h.add('cushion', cream, 0, .34, .388, .032, .1, .024);
      h.add('cushion', cream, 0, .302, .383, .142, .024, .023);
      h.add('orb', ink, -.135, -.006, .272, .154, .142, .048, 0, -.319, .125);
      h.add('hoop', gold, .312, -.164, .178, .094, .114, .179);
      h.add('petal', p.hair, 0, -.225, .187, .133, .154, .087, .269, 0, Math.PI);
      return;
    case 'space':
      h.add('hood', cream, 0, .007, -.009, .813, .736, .715);
      h.add('orb', trim, 0, .002, -.342, .427, .214, .068);
      for (let i = -1; i <= 1; i++) h.add('cushion', '#246184', i * .099, .002, -.38, .052, .122, .026);
      h.add('hoop', '#303451', 0, -.004, .264, .704, .617, .743);
      h.add('hoop', trim, 0, -.004, .288, .676, .594, .456);
      h.add('cushion', sky, 0, .274, .296, .131, .043, .057);
      for (const s of [-1, 1]) {
        h.add('roll', trim, s * .356, -.017, 0, .276, .086, .276, 0, 0, -s * front);
        h.add('roll', cream, s * .406, -.017, 0, .193, .036, .193, 0, 0, -s * front);
        h.add('roll', gold, s * .426, -.017, 0, .094, .022, .094, 0, 0, -s * front);
      }
      return;
    case 'band':
    case 'mask':
    case 'stripe':
      h.add('roll', hat === 'mask' ? ink : trim, 0, .178, -.017, .764, .092, .738);
      if (hat === 'stripe') {
        h.add('roll', cream, 0, .171, -.017, .77, .021, .744);
        h.add('orb', fabric, .166, .175, .317, .071, .083, .032, 0, 0, -.227);
      } else {
        h.add('orb', trim, -.296, .172, -.249, .13, .115, .137);
        for (const s of [-1, 1]) h.add('cushion', trim, -.349, .124 + s * .037, -.296, .093, .302, .058, .355, 0, -.677 + s * .422);
      }
      if (hat === 'mask') {
        h.add('cushion', '#acced8', 0, .18, .35, .286, .092, .035);
        for (const s of [-1, 1]) h.add('roll', ink, s * .109, .18, .367, .029, .017, .029, front);
      }
      return;
    case 'jet':
    case 'earmuffs':
    case 'phones': {
      const fluffy = hat === 'earmuffs', shell = fluffy ? cream : fabric;
      const height = p.cut === 'bald' ? .648 : .795;
      h.add('arch', shell, 0, -.007, -.029, .798, height, 1.42);
      h.add('arch', trim, 0, -.007, -.029, .819, height + .021, .88);
      for (const s of [-1, 1]) {
        h.add('roll', trim, s * .355, -.007, -.01, .267, .123, .254, 0, 0, -s * front);
        h.add('roll', shell, s * .413, -.007, -.01, .191, .055, .186, 0, 0, -s * front);
        h.add('roll', fluffy ? trim : '#fe4c90', s * .445, -.007, -.01, .088, .023, .088, 0, 0, -s * front);
        if (fluffy) h.add('orb', cream, s * .33, -.113, 0, .142, .123, .177);
        if (hat === 'jet') h.add('cushion', trim, s * .36, .123, -.141, .064, .113, .366, .45);
      }
      if (hat === 'phones' && p.cut === 'swept') {
        h.add('orb', '#f654ad', -.184, .153, .239, .051, .239, .08, 0, 0, -.473);
        h.add('cushion', trim, .22, .143, .254, .134, .029, .03, 0, 0, -.344);
      }
      return;
    }
    case 'elf':
      for (const s of [-1, 1]) {
        h.add('petal', '#ffcea1', s * .343, .017, .077, .152, .266, .143, 0, 0, -1.04 * s);
        h.add('hoop', gold, s * .355, -.068, .094, .063, .089, .137);
        for (let i = 0; i < 4; i++) h.add('petal', i % 2 ? '#85c844' : '#3c9145', (.049 + i * .081) * s,
          .21 + .016 * i, .281 - i * i * .009, .073, .156, .049, 0, .229 * i * s, -.924 * s);
      }
      h.add('cushion', gold, 0, .172, .291, .069, .069, .04, 0, 0, Math.PI / 4);
      return;
    case 'chef':
      h.add('roll', cream, 0, .251, -.016, .723, .167, .66);
      h.add('roll', trim, 0, .197, -.016, .728, .031, .666);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        h.add('orb', '#fffdf1', .209 * Math.sin(a), .38 + .019 * Math.cos(a * 3), .167 * Math.cos(a), .364, .281, .334);
      }
      h.add('orb', cream, 0, .417, -.019, .377, .273, .334);
      return;
    case 'detective':
      h.add('bonnet', fabric, 0, .286, -.018, .734, .276, .701);
      h.add('roll', '#714326', 0, .182, -.019, .746, .076, .71);
      for (const s of [-1, 1]) {
        h.add('orb', '#a16a3c', 0, .16, .259 * s, .517, .066, .338, s * .124);
        h.add('arch', '#603929', .05 * s, .182, -.02, .704, .5, .521);
        h.add('arch', trim, 0, .185, -.018, .753, .525, .452, 0, s * .59);
        h.add('petal', '#553328', .059 * s, .438, -.019, .074, .162, .077, 0, 0, 1.339 * s);
      }
      h.add('roll', trim, 0, .207, -.019, .743, .016, .701);
      glasses(h, ink);
      return;
    case 'glasses':
      glasses(h, '#4c3944');
      return;

    case 'cap':
    case 'pilot':
    case 'sailor':
    case 'visor':
    case 'sun': {
      const sailor = hat === 'sailor', pilot = hat === 'pilot', wide = hat === 'sun';
      const color = sailor ? cream : wide ? '#ffd664' : pilot ? '#9d532c' : fabric;
      h.add('roll', trim, 0, .196, -.013, .746, .079, .701);
      if (hat !== 'visor') {
        h.add(sailor ? 'roll' : 'bonnet', color, 0, .287, -.009, sailor ? .776 : .734, sailor ? .149 : .242, .675);
        h.add('orb', trim, 0, sailor ? .36 : .409, -.028, .099, .051, .099);
      }
      if (wide) h.add('rim', color, 0, .182, 0, .878, .06, .825);
      else if (!pilot) h.add('orb', sailor ? ink : color, 0, .165, .293, .579, .049, .301, .132);
      if (hat === 'cap' || sailor) {
        h.add('roll', sailor ? trim : cream, 0, .281, .311, .118, .062, .118, front);
        h.add('cushion', sailor ? gold : trim, 0, .281, .347, .054, .054, .016, 0, 0, Math.PI / 4);
      }
      if (pilot) for (const s of [-1, 1]) {
        h.add('orb', color, .316 * s, .088, -.023, .129, .421, .266, .111);
        h.add('roll', '#ffc26c', .388 * s, -.009, 0, .148, .051, .148, 0, 0, -s * front);
        h.add('orb', ink, .115 * s, .246, .313, .207, .149, .104);
        h.add('orb', '#66cde2', .115 * s, .246, .345, .158, .109, .066);
      }
      if (wide) flower(h, -.255, .267, .207, '#ff7035', .831);
      return;
    }
    case 'beret':
      h.add('cushion', trim, -.04, .293, -.014, .762, .233, .674, .051, -.062, .152);
      h.add('roll', '#5a2e45', 0, .191, -.017, .737, .063, .697);
      h.add('roll', trim, -.076, .402, -.019, .067, .09);
      h.add('cushion', cream, -.183, .255, .311, .104, .119, .04, 0, 0, .199);
      h.add('roll', gold, -.185, .26, .337, .063, .022, .063, front);
      return;
    case 'beanie':
    case 'pom':
      h.add('bonnet', fabric, 0, .293, -.021, .723, .309, .68);
      h.add('roll', trim, 0, .196, -.017, .754, .133, .715);
      for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        h.add('orb', trim, .366 * Math.sin(a), .197, .346 * Math.cos(a) - .017, .065, .125, .046, 0, a);
      }
      if (hat === 'pom') h.add('orb', trim, 0, .491, -.03, .191, .161, .182, 0, 0, .192);
      else h.add('orb', fabric, -.007, .442, -.046, .113, .066, .106);
      h.add('cushion', '#aa6538', .177, .201, .302, .098, .119, .031, 0, .494);
      h.add('roll', cream, .186, .201, .317, .058, .023, .058, front, 0, -.494);
      return;
    case 'shell':
      for (let i = -2; i <= 2; i++) {
        h.add('orb', i % 2 ? '#ffd1d2' : trim, i * .042, .274 - i * i * .008, .256, .061, .162, .081, 0, 0, -.37 * i);
      }
      for (let i = -3; i <= 3; i++) h.add('orb', cream, .092 * i, .199 - .011 * Math.abs(i), .305 - .008 * i * i, i ? .053 : .093);
      for (const s of [-1, 1]) h.add('orb', '#ffe1c2', .336 * s, -.15, .177, .066);
      return;
    case 'sides':
    case 'clips':
    case 'star': {
      const star = hat === 'star', x = star ? -.213 : .217;
      if (hat !== 'star') for (const i of [-1, 1]) {
        h.add('cushion', hat === 'sides' ? ink : trim, -x, .153 + i * .032, .265, .137, .026, .035, 0, 0, .387);
      }
      if (hat !== 'clips') {
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * .4;
          h.add('petal', gold, x + .063 * Math.sin(a), .175 + .063 * Math.cos(a), .269, .099, .108, .055, 0, 0, -a);
        }
        h.add('roll', gold, x, .175, .274, .101, .049, .101, front);
      }
      if (hat === 'sides') h.add('hoop', gold, .31, -.144, .061, .093, .108, .147);
      return;
    }
    case 'butterfly':
    case 'wings':
      for (const s of [-1, 1]) {
        if (hat === 'butterfly') {
          h.add('petal', fabric, -.216 + s * .066, .223, .263, .126, .182, .061, 0, 0, -.716 * s);
          h.add('petal', trim, -.216 + s * .063, .134, .265, .087, .111, .054, 0, 0, .719 * s);
          h.add('orb', trim, -.216 + s * .081, .242, .285, .052);
        } else {
          // 由鬓角向两侧展开，正面和俯视都能看见羽尖，根部用圆扣固定。
          for (let i = 0; i < 3; i++) h.add('petal', i === 1 ? cream : trim, s * (.399 + .013 * i), .16 - .06 * i, .036 - .027 * i,
            .086, .277 - .047 * i, .13, -.39, 0, -s * (.699 + .374 * i));
          h.add('roll', gold, .343 * s, .086, .111, .126, .073, .127, front, 0, -s * .434);
          h.add('orb', fabric, .357 * s, .086, .14, .074, .076, .051);
        }
      }
      if (hat === 'butterfly') h.add('orb', ink, -.216, .185, .284, .038, .162, .046);
      return;
    case 'crown':
    case 'lotus':
    case 'pearl':
      for (let i = -3; i <= 3; i++) {
        const z = .283 - .011 * i * i, y = .212 + .021 * Math.abs(i);
        if (hat === 'pearl') h.add('orb', cream, i * .085, y, z, i ? .082 : .116);
        else if (hat === 'lotus') h.add('petal', i % 2 ? trim : fabric, i * .049, .282 - .009 * i * i, z, .087, .204, .071, 0, 0, -.443 * i);
        else {
          h.add('cushion', '#ed9e22', i * .082, y, z, .107, .081, .057, 0, .217 * i);
          if (i % 2 === 0) h.add('petal', gold, i * .082, y + .103, z, .162, i === 0 ? .253 : .152, .082);
        }
      }
      h.add('cushion', hat === 'pearl' ? trim : '#58d9be', 0, .217, .323, .065, .065, .031, 0, 0, Math.PI / 4);
      return;
    case 'leaf':
    case 'sprout':
    case 'flame':
    case 'feather':
    case 'plume': {
      const high = hat === 'sprout', fire = hat === 'flame';
      const x = high ? 0 : -.22, z = high ? -.013 : .241;
      const color = high || hat === 'leaf' ? '#47ae5b' : fire ? '#ff6e11' : trim;
      for (let i = -1; i <= 1; i++) {
        const y = high ? .372 : .276;
        h.add('petal', i ? color : high ? '#b2e546' : fire ? gold : cream, x + .068 * i, y - Math.abs(i) * .032,
          z + .019 * i, .111, hat === 'plume' ? .316 : .238, .088, 0, 0, -i * .65 + (high ? 0 : .31));
      }
      if (!high) h.add('roll', gold, x + .033, .182, .274, .092, .052, .092, front);
      return;
    }
    case 'lantern':
      h.add('cushion', gold, -.272, .188, .054, .289, .037, .069, 0, 0, -.111);
      h.add('orb', trim, -.39, .086, .057, .121, .157, .119);
      h.add('roll', gold, -.39, .003, .057, .1, .033);
      h.add('cushion', coral, -.39, -.057, .057, .033, .107, .039);
      h.add('cushion', cream, -.39, .086, .12, .056, .061, .021, 0, 0, Math.PI / 4);
      return;
    case 'bow':
      bow(h, -.168, .219, .266, trim);
      return;
    case 'ribbons':
      for (const s of [-1, 1]) {
        bow(h, s * .259, .187, .209, trim);
        h.add('cushion', trim, .331 * s, .009, .167, .069, .344, .046, .32, 0, .211 * s);
      }
      return;
    case 'snow':
      for (const a of [0, Math.PI / 3, -Math.PI / 3]) h.add('cushion', cream, .21, .192, .263, .031, .237, .037, 0, 0, a);
      h.add('roll', trim, .21, .192, .283, .091, .045, .091, front);
      return;
    case 'cloud':
      for (let i = -1; i <= 1; i++) {
        h.add('orb', cream, .177 + .084 * i, i === 0 ? .238 : .2, .253, .133, i === 0 ? .153 : .088, .087);
        h.add('petal', trim, .177 + .055 * i, i === 0 ? .079 : .106, .267, .033, .062, .042);
      }
      return;
    case 'flower':
      flower(h, -.238, .204, .254, trim);
      return;
  }
}
