import { blend, tint, type Part, type Point } from './animalParts';
import type { Pet } from './figureLooks';

const { sin, cos, PI } = Math;
const gold = '#ffc03d', white = '#fff5dd', dark = '#413045';

/** 输入部件、花心、半径及两层配色，在略朝上的弧面上铺花瓣，无返回值。 */
function flower(head: Part, [x, y, z]: Point, r: number, color: string, center: string, count = 5): void {
  for (let i = 0; i < count; i++) {
    const a = 2 * PI * i / count;
    head.oval(color, [x + r * .56 * sin(a), y + r * .51 * cos(a), z - r * .196 * cos(a)],
      [r * (count > 6 ? .26 : .394), r * .5, r * .23], [-.31, 0, -a]);
  }
  head.oval(center, [x, y + .006, z + .017], [r * .391, r * .377, r * .23]);
}

/** 输入部件、中心和大小，塑造带鼓面和圆润边缘的五角星，无返回值。 */
function star(part: Part, [x, y, z]: Point, r: number, color: string): void {
  part.surface(50, 12, (u, v) => {
    const a = (v - .5) * PI, d = r * cos(a) * (.81 + .198 * cos(u * 5));
    return [x + d * sin(u), y + d * cos(u), z - r * .367 * sin(a) - d * .208 * cos(u), tint(color)];
  });
}

/** 输入公仔头部、中心和颜色，系上有折痕和垂带的双层蝴蝶结，无返回值。 */
function bow(head: Part, [x, y, z]: Point, color: string): void {
  for (const s of [-1, 1]) {
    head.sweep(color, [[x, y, z, .008], [x + s * .047, y + .008, z, .048, .027],
      [x + s * .082, y + .013, z - .012, .055, .026], [x + s * .097, y + .017, z - .017, 0]]);
    head.sweep('#d7446b', [[x, y, z, .009], [x + s * .032, y - .033, z, .022, .014],
      [x + s * .063, y - .072, z + .012, .025, .009], [x + s * .057, y - .085, z + .012, 0]]);
    head.oval('#ffb1b5', [x + s * .046, y + .007, z + .024], [.024, .007, .005], [0, 0, .27 * s]);
  }
  head.oval(color, [x, y, z + .018], [.033, .036, .024], [0, 0, 0], .69);
  head.oval(white, [x, y, z + .041], [.017, .017, .008]);
}

/** 输入动物头部、方向、耳心、半径、倾斜与折耳量，沿耳窝、轮缘和耳背闭合塑形，无返回值。 */
function ear(head: Part, s: number, center: Point, size: Point, tilt: number, taper: number, coat: string,
  inside: string, fold = 0, tip?: string): void {
  const [x, y, z] = center, [w, h, d] = size;
  const outer = tint(coat), accent = tint(tip ?? coat);
  const rim: [number, number, string][] = [
    [0, .547, inside], [.35, .504, inside], [.51, .489, inside], [.6, .552, '#c5726b'],
    [.642, .64, coat], [.772, .696, coat], [.9, .556, coat], [1, .029, coat],
    [.96, -.349, coat], [.805, -.69, coat], [.56, -.924, coat], [0, -1, coat],
  ];
  head.surface(44, rim.length - 1, (u, v) => {
    const [r, front, color] = rim[Math.round(v * (rim.length - 1))];
    const t = cos(u) * r, across = w * sin(u) * r * (1 - taper * t);
    // 折耳按圆弧弯曲，内耳和耳背随切线一起翻下去，保留耳尖厚度。
    const a = fold * Math.max(0, t), along = .6 * across + .8 * front * d;
    const bend = a ? (h / fold - along) * (1 - cos(a)) : 0;
    const dy = a ? (h / fold - along) * sin(a) : h * t;
    return [s * (x + tilt * t + .6 * bend) + across, y + dy,
      z + front * d - .127 * across * s - t * .027 + .8 * bend,
      (color === coat ? outer.clone() : tint(color)).lerp(accent, tip ? blend(t - .559, .291) : 0)];
  });
}

/** 输入动物和头部，按物种雕出耳形、翎羽、鹿角及脸侧毛束，无返回值。 */
function ears({ species: id, fur, bib }: Pet, head: Part): void {
  const panda = id === 'panda' || id === 'giant_panda', fox = id === 'red_fox';
  for (const s of [-1, 1]) {
    if (id === 'orange_tabby' || id === 'cow_cat') {
      const coat = id === 'cow_cat' && s > 0 ? '#352b40' : fur;
      const h = id === 'orange_tabby' ? .133 : .158;
      ear(head, s, [.261, .241, .007], [.129, h, .126], id === 'cow_cat' ? .076 : .052, .542, coat, '#ffac9b');
      head.sweep(bib, [[s * .219, .195, .125, 0], [s * .25, .228, .116, .023, .02], [s * .286, .257, .084, 0]]);
    } else if (id === 'british_shorthair') {
      ear(head, s, [.266, .218, .006], [.122, .118, .123], .039, .27, '#73829f', '#eba0a2');
    } else if (id === 'shiba') {
      ear(head, s, [.247, .238, -.006], [.124, .167, .14], .037, .445, fur, '#ffcd9b');
    } else if (id === 'beagle') {
      // 垂耳从额角沿面颊向外翻，末端内扣。侧面保留一条焦糖色边缘。
      head.sweep(t => tint('#6c382b').lerp(tint('#9e5630'), blend(t - .33, .72)),
        [[s * .212, .187, -.016, 0], [s * .312, .153, .015, .066, .091], [s * .352, .061, .046, .088, .129],
          [s * .383, -.085, .09, .094, .123], [s * .372, -.189, .088, .076, .093], [s * .345, -.234, .078, 0]]);
      head.sweep('#bb6b36', [[s * .39, .027, .151, 0], [s * .423, -.061, .189, .013, .009], [s * .414, -.147, .164, 0]]);
    } else if (fox || id === 'fennec') {
      if (fox) ear(head, s, [.254, .284, -.014], [.119, .204, .132], .072, .54, fur, '#ffb493', 0, dark);
      else ear(head, s, [.276, .278, -.014], [.152, .215, .139], .11, .226, fur, '#f29e81', 0, '#a76647');
      for (let j = 0; j < 2; j++) {
        const y = -.066 - j * .054;
        head.sweep(bib, [[.218 * s, y, .056, 0], [.299 * s, y - .024, .088, .06, .083],
          [(.373 - j * .021) * s, y - .013, .109, .036, .041], [(.429 - j * .032) * s, y + .019, .097, 0]]);
      }
    } else if (panda) {
      ear(head, s, [.26, .234, -.026], [.121, .119, .13], .006, 0, fur, id === 'panda' ? '#cf797a' : '#785662');
    } else if (id === 'otter' || id === 'marmot') {
      const otter = id === 'otter';
      ear(head, s, [otter ? .336 : .291, otter ? .132 : .197, -.026], [.089, .091, .088], .013, .06, fur, '#ee9c74');
    } else if (id === 'bunny') {
      ear(head, s, [.158, .403, .023], [.091, .209, .089], s > 0 ? .038 : .055, .02, fur, '#ffa5b7', s > 0 ? 2.37 : 0);
    } else if (id === 'owl') {
      head.sweep(fur, [[.126 * s, .175, -.044, 0], [.192 * s, .232, -.024, .106, .137],
        [.283 * s, .308, -.015, .068, .087], [.342 * s, .404, -.043, 0]]);
      head.sweep('#ac6caf', [[.145 * s, .219, .109, 0], [.227 * s, .251, .097, .033, .021], [.314 * s, .345, .022, 0]]);
    } else if (id === 'bee') {
      head.sweep(dark, [[s * .098, .262, .01, .016], [s * .124, .37, .034, .014], [s * .193, .433, .028, .012]]);
      head.oval(dark, [s * .193, .433, .028], [.044, .045, .043]);
      head.oval('#ffe6ab', [s * .185, .448, .066], [.011, .01, .006]);
    } else if (id === 'dragon') {
      head.sweep(fur, [[s * .217, .071, .008, 0], [s * .325, .115, -.004, .087, .073], [s * .437, .217, -.036, 0]]);
      head.sweep('#ffac5a', [[s * .297, .073, .068, 0], [s * .341, .115, .064, .036, .016], [s * .399, .177, .019, 0]]);
      head.sweep(gold, [[s * .186, .189, -.024, .054], [s * .199, .327, -.039, .052],
        [s * .232, .404, -.082, .04], [s * .22, .467, -.07, .027], [s * .213, .486, -.058, 0]]);
      head.sweep(gold, [[s * .204, .306, -.037, .034], [s * .279, .349, -.036, .033],
        [s * .316, .391, -.053, .021], [s * .316, .408, -.058, 0]]);
    }
  }
}

/** 输入头部，为阿灰做一圈带起伏内外沿的金冠，返回为空。 */
function crown(head: Part): void {
  head.surface(64, 10, (u, t) => {
    const bump = .067 * (.5 + .5 * cos(5 * u)) ** 3;
    const r = .104 + .031 * (1 - Math.abs(2 * t - 1)) - (t > .5 ? .012 : 0);
    const y = .288 + (.086 + bump) * (1 - Math.abs(2 * t - 1));
    return [r * sin(u), y, r * cos(u) + .011, tint(t > .5 ? '#d37b1b' : gold)];
  });
  head.oval('#eca321', [0, .315, .011], [.126, .029, .126]);
  head.oval('#ffe882', [0, .328, .011], [.126, .012, .126]);
  for (let i = 0; i < 5; i++) {
    const u = i * 2 * PI / 5;
    head.oval('#fff2af', [.129 * sin(u), .437, .129 * cos(u) + .011], [.02, .02, .02]);
  }
  head.oval('#1478ad', [0, .359, .143], [.026, .037, .014]);
  head.oval('#9dfaff', [-.008, .369, .156], [.009, .012, .004]);
}

/** 输入头部，叠出有接缝、系绳和垂穗的年节小帽，无返回值。 */
function festival(head: Part): void {
  head.oval('#bf2135', [0, .295, .011], [.166, .106, .164]);
  for (let i = 0; i < 6; i++) {
    const a = i * PI / 3;
    head.sweep('#ffb43c', [[0, .402, .011, .005], [.106 * sin(a), .376, .011 + .106 * cos(a), .006],
      [.159 * sin(a), .32, .011 + .159 * cos(a), .005]], [cos(a), 0, -sin(a)]);
  }
  head.oval(dark, [0, .306, .01], [.179, .024, .18], [0, 0, 0], .73);
  head.oval(gold, [0, .318, .01], [.178, .011, .18]);
  head.oval(gold, [0, .402, .011], [.055, .02, .054]);
  head.oval('#ff6052', [0, .441, .011], [.056, .05, .056]);
  head.oval(gold, [0, .309, .189], [.034, .032, .015]);
  head.oval('#27bfac', [0, .309, .203], [.02, .02, .009]);
  head.sweep(gold, [[.02, .417, .031, .006], [.115, .392, .083, .006], [.217, .348, .112, .006], [.286, .31, .11, .006]]);
  head.oval(gold, [.286, .301, .11], [.022, .022, .022]);
  head.sweep('#ef393c', [[.286, .302, .111, 0], [.286, .267, .119, .015], [.297, .203, .136, .029], [.296, .197, .136, 0]]);
}

/** 输入头部和位置，做一枚两面烘烤、带巧克力豆的饼干，无返回值。 */
export function cookie(part: Part, [x, y, z]: Point, r: number, sandwich: boolean): void {
  const crust = sandwich ? '#55312a' : '#ec963d';
  if (sandwich) {
    part.oval(crust, [x, y, z - .022], [r, r, .019], [0, 0, 0], .72);
    part.oval(white, [x, y, z - .012], [.96 * r, .96 * r, .014], [0, 0, 0], .81);
  }
  part.oval(crust, [x, y, z], [r, r, .016]);
  part.oval(sandwich ? '#774435' : '#ffd078', [x, y, z + .008], [r * .84, r * .84, .012]);
  for (let i = 0; i < 5; i++) {
    const a = i * PI * .4;
    part.oval('#7a3823', [x + r * .59 * cos(a), y + r * .59 * sin(a), z + .019], [.007, .007, .004]);
  }
  if (sandwich) star(part, [x, y, z + .019], .021, white);
}

/** 输入公仔和头部，组合头顶与耳边的小物，正面、俯视和背面都保留清楚的外轮廓，无返回值。 */
export function animalEars(p: Pet, head: Part): void {
  ears(p, head);
  switch (p.species) {
    case 'orange_tabby':
      head.oval('#ff831d', [-.019, .362, .012], [.101, .075, .101]);
      head.sweep('#628636', [[-.02, .421, .013, .012], [0, .461, .012, .009], [.021, .468, .009, 0]]);
      head.sweep('#69ba38', [[-.02, .434, .016, 0], [.05, .451, .02, .029, .041], [.12, .428, .016, 0]]);
      head.oval('#ffdb70', [-.059, .389, .099], [.016, .011, .006]);
      break;
    case 'cow_cat':
      head.mount([.255, .207, .199], [-.48, .52, -.066], () => cookie(head, [0, 0, 0], .067, true));
      break;
    case 'british_shorthair':
      crown(head);
      break;
    case 'bunny':
      bow(head, [.174, .277, .153], p.trim);
      break;
    case 'panda':
      festival(head);
      break;
    case 'giant_panda':
      head.sweep('#428637', [[0, .281, .017, .012], [-.016, .341, .012, .012], [-.013, .366, .019, .009]]);
      for (const s of [-1, 1]) head.sweep(s > 0 ? '#489f37' : '#94d637',
        [[-.012, .345, .017, 0], [s * .074, .394, .017, .038, .055], [s * .16, s < 0 ? .394 : .462, -.011, 0]]);
      break;
    case 'frog':
      head.oval('#3eae52', [.009, .213, -.014], [.142, .023, .138], [-.132, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = i * PI / 3;
        head.oval('#ff86a4', [.009 + .039 * sin(a), .27, -.009 + .038 * cos(a)], [.029, .066, .026], [.607 * cos(a), 0, -.607 * sin(a)]);
      }
      head.oval('#ffdd53', [.009, .289, -.009], [.038, .039, .038]);
      break;
    case 'otter':
      head.mount([.252, .176, .21], [-.28, .559, .173], () => {
        star(head, [0, 0, 0], .087, '#ff8650');
        for (let i = 0; i < 5; i++) head.oval(white, [.037 * sin(i * 1.257), .037 * cos(i * 1.257),
          .028 - .007 * cos(i * 1.257)], [.007, .007, .005]);
      });
      break;
case 'shiba':
      for (const s of [-1, 1]) head.sweep('#f5923e',
        [[s * .053, .242, .053, 0], [s * .025, .305, .056, .037, .051], [.045 + s * .061, .352 - s * .016, .021, 0]]);
      break;
    case 'beagle':
      for (const i of [0, 1]) head.sweep(i ? '#ebaa62' : p.bib,
        [[.055 + .047 * i, .222, .006, 0], [.036 + .061 * i, .297, .013, .041, .041], [-.015 + .061 * i, .336, .037, 0]]);
      break;
    case 'penguin':
      head.sweep('#369fb6', [[-.366, .012, 0, .028], [-.297, .232, .016, .023], [0, .356, .015, .028],
        [.297, .232, .016, .023], [.366, .012, 0, .028]]);
      for (const s of [-1, 1]) {
        head.oval('#4eced4', [s * .364, .019, .027], [.082, .118, .121]);
        head.oval('#e1fff4', [s * .416, .02, .027], [.037, .091, .087]);
        head.oval('#69d6e0', [s * .441, .02, .027], [.015, .049, .049]);
      }
      head.sweep(p.fur, [[0, .291, .097, 0], [.012, .347, .111, .042, .032], [.096, .405, .088, 0]]);
      break;
    case 'owl':
      head.sweep(gold, [[.052, .307, .195, 0], [-.006, .31, .196, .019], [-.046, .263, .238, .032],
        [-.026, .218, .269, .029], [.029, .209, .273, .016], [.068, .24, .253, 0]]);
      star(head, [.034, .264, .246], .037, '#fff79e');
      break;
    case 'red_fox':
    case 'dragon':
      for (const i of [-1, 0, 1]) {
        const dragon = p.species === 'dragon';
        if (dragon) head.sweep(i ? '#f98135' : gold, [[i * .069, .246, .079, 0], [i * .062, .314, .078, .044, .049],
          [i * .069, .365, .047, .03, .041], [i * .079, i ? .37 : .433, -.021, 0]]);
        head.sweep(i ? '#ffb443' : white, [[i * .032, .122, .285, 0],
          [i * .052, i ? .143 : .177, i ? .291 : .279, .017, .012], [i * .096, i ? .174 : .231, i ? .249 : .237, 0]]);
      }
      break;
    case 'fennec':
      head.sweep(p.trim, [[-.239, .202, .153, .014], [-.127, .226, .226, .019], [0, .196, .265, .016],
        [.127, .226, .226, .019], [.239, .202, .153, .014]]);
      head.oval(gold, [0, .19, .277], [.046, .058, .018], [0, 0, 0], 1.42);
      head.oval('#45e0cc', [0, .19, .294], [.029, .041, .012], [0, 0, 0], 1.42);
      break;
    case 'bee':
      head.mount([.208, .212, .211], [-.329, .466, .023], () => flower(head, [0, 0, 0], .091, white, gold, 7));
      break;
    case 'marmot':
      head.mount([-.232, .184, .218], [-.35, -.5, .064], () => flower(head, [0, 0, 0], .098, '#ffc739', '#874432', 9));
      break;
    case 'whale':
      for (const i of [-1, 0, 1]) {
        const x = .137 * i, h = i ? .422 : .49;
        head.sweep('#82edef', [[.02 * i, .294, 0, .021], [x * .42, h - .04, -.016, .023], [x * .757, h - .019, -.022, 0]]);
        head.oval('#6edff9', [x, h + .021, -.016], [.039, .055, .038], [0, 0, -i * .86]);
        head.oval(white, [x - .011, h + .032, .019], [.009, .011, .004]);
      }
      break;
    case 'puffin':
      head.oval(white, [0, .356, .028], [.192, .084, .177], [0, 0, 0], .75);
      head.oval('#315b82', [0, .32, .033], [.182, .039, .181], [0, 0, 0], .62);
      head.oval(gold, [0, .303, .032], [.182, .011, .177]);
      star(head, [0, .35, .211], .043, gold);
      break;
  }
}
