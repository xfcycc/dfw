import { blend, tint, type Part, type Parts } from './animalParts';
import { cookie } from './animalEars';
import type { Pet } from './figureLooks';

const { sin, cos, PI, abs } = Math;
const milk = '#fff3d4', gold = '#ffc347', brown = '#69363c';

/** 输入动物、手臂和脚，在同一肩轴上分别塑出肉垫、蹼、鳍或分层飞羽，无返回值。 */
function limbs({ species: id, fur, bib }: Pet, arm: Part, feet: Part): void {
  const bear = id === 'giant_panda' || id === 'panda', bird = id === 'penguin' || id === 'owl' || id === 'puffin';
  const frog = id === 'frog', whale = id === 'whale', bee = id === 'bee';
  const tip = bear || id === 'otter' || id === 'british_shorthair' || id === 'dragon' || frog ? fur
    : id === 'red_fox' || bee ? '#583445' : bib;
  if (bird || whale) {
    arm.sweep(fur, [[0, .026, 0, 0], [.043, -.052, -.012, .071, .099],
      [.079, -.154, .011, .049, .079], [.08, -.221, .044, 0]]);
    if (id !== 'penguin') {
      for (let i = 0; i < 3; i++) {
        const z = .079 - i * .063;
        arm.oval(whale ? '#79d5fb' : id === 'owl' ? '#976199' : '#435370',
          [.099, -.127, z - .018], [.03, .084 - .009 * i, .039], [-.146, 0, .203]);
        if (id === 'owl') arm.oval('#ffcb80', [.122, -.151, z - .019], [.009, .022, .016]);
      }
    }
  } else {
    arm.oval(bee ? tip : fur, [.041, -.074, .004], [.069, .116, .077], [-.41, 0, .437]);
    arm.oval(tip, [.069, -.147, .058], [.072, .074, .074]);
    if (frog) {
      for (let i = -1; i <= 1; i++) {
        arm.oval('#b9e445', [.069 + i * .047, -.176, .106], [.024, .043, .029], [-.41, 0, .47 * i]);
        arm.oval('#b9ed67', [.069 + i * .059, -.211 + .011 * abs(i), .118], [.028, .026, .027]);
      }
    } else if (!bee) {
      arm.oval(bear ? '#b8767d' : '#ef9081', [.061, -.158, .124], [.034, .028, .01]);
      for (let i = -1; i <= 1; i++) arm.oval('#ffb3a2', [.066 + i * .028, -.119 + .007 * abs(i), .124 - .005 * abs(i)], [.011, .012, .006]);
    }
  }
  for (const s of [-1, 1]) {
    const foot = bird ? '#fba32c' : whale ? '#539fdd' : tip;
    const x = s * .102;
    feet.oval(foot, [x, bird || frog || whale ? .158 : .182, .062],
      [.092, bird || frog || whale ? .05 : .075, .122], [0, s * .114, 0]);
    for (const i of [-1, 0, 1]) {
      if (frog || bird) {
        feet.oval(frog ? '#bcf06b' : '#ffb533', [x + .052 * i, .141, .157 - .027 * abs(i)],
          [.036, .027, .052], [0, .48 * i, 0]);
      } else if (!whale) {
        feet.oval(bear ? '#70505c' : id === 'dragon' ? milk : id === 'red_fox' ? '#99524c' : tip,
          [x + .039 * i, .156, .167 - .017 * abs(i)], [.023, .029, .026]);
      }
    }
  }
}

/** 输入竹枝部件，在镜像左爪的局部坐标内制作竹节和叶尖，握拳时一起转动，无返回值。 */
export function bamboo(twig: Part): void {
  twig.sweep('#6ab838', [[-.016, -.287, -.037, 0], [-.013, -.28, -.031, .029], [.066, -.191, .075, .029],
    [.174, -.07, .219, .029], [.181, -.062, .228, 0]]);
  for (const i of [-1, 1]) {
    const x = .066 + .059 * i, y = -.191 + .066 * i, z = .075 + .079 * i;
    twig.sweep('#cbec68', [[x - .006, y - .007, z - .008, .029], [x, y, z, .035], [x + .006, y + .007, z + .008, .029]]);
    twig.sweep(i > 0 ? '#81d444' : '#41a350', [[.15, -.09, .185, 0],
      [.176 + i * .052, -.065, .241, .03, .021], [.196 + i * .104, -.044, .282, 0]]);
  }
}

/** 输入动物与独立尾轴，沿脊线分配毛色、环纹或鳞片。所有坐标以腰后为原点，无返回值。 */
function plume({ species: id, fur, bib }: Pet, tail: Part): void {
  const fox = id === 'red_fox' || id === 'fennec';
  if (id === 'shiba') {
    tail.sweep(t => tint(fur).lerp(tint(bib), blend(t - .664, .059)),
      [[0, .016, -.012, 0], [-.143, 0, -.09, .068], [-.303, -.013, -.091, .081], [-.408, .067, -.072, .085],
        [-.401, .189, -.073, .084], [-.307, .249, -.089, .077], [-.23, .195, -.115, .067],
        [-.255, .11, -.097, .053], [-.315, .102, -.085, 0]]);
  } else if (fox || id === 'dragon') {
    const dragon = id === 'dragon';
    tail.sweep(t => tint(fur).lerp(tint(dragon ? '#ff9e2f' : bib), blend(t - .649, .043)),
      [[0, .016, 0, 0], [-.133, -.01, -.09, .067], [-.282, -.021, -.082, dragon ? .077 : .106],
        [-.386, .047, -.002, dragon ? .067 : .115], [-.438, .152, .087, dragon ? .049 : .099],
        [-.429, .233, .15, dragon ? .036 : .063], [-.457, .324, .181, 0]]);
    if (dragon) {
      for (const i of [-1, 0, 1]) tail.sweep(i ? '#ff7127' : gold, [[-.427, .168, .122, 0],
        [-.426 + i * .028, .234, .163, .038, .045], [-.419 + i * .054, .286, .183, .034, .031],
        [-.451 + i * .05, i ? .342 : .404, .177, 0]]);
      for (let i = 0; i < 3; i++) tail.oval(gold, [-.109 - .074 * i, .063, -.071], [.036, .048, .032], [0, 0, .33]);
    }
  } else if (id === 'whale') {
    tail.sweep(fur, [[0, .024, .022, 0], [-.122, .012, -.113, .088], [-.24, .067, -.154, .074], [-.313, .176, -.143, .033]]);
    for (const s of [-1, 1]) tail.sweep(fur, [[-.301, .142, -.15, .011],
      [-.323 + s * .075, .199, -.149, .057, .032], [-.33 + s * .16, .241 + s * .031, -.121, 0]]);
  } else if (id === 'penguin' || id === 'owl' || id === 'puffin') {
    for (let i = -1; i <= 1; i++) tail.oval(fur, [i * .058, .008, -.074], [.057, .046, .12], [.093, -.39 * i, 0]);
  } else if (id === 'panda' || id === 'giant_panda' || id === 'bunny') {
    tail.oval(bib, [0, .005, -.072], [.081, .078, .081]);
    if (id === 'bunny') for (let i = 0; i < 6; i++) tail.oval(fur, [.053 * cos(i * PI / 3),
      .005 + .053 * sin(i * PI / 3), -.097], [.039, .038, .044]);
  } else if (id === 'otter') {
    tail.sweep(fur, [[0, .034, .008, 0], [-.096, .006, -.101, .086, .078], [-.201, -.048, -.163, .099, .071],
      [-.349, -.069, -.104, .077, .05], [-.427, -.053, .012, .046, .039],
      [-.429, -.019, .076, .029, .026], [-.412, .012, .107, 0]], [0, 1, 0]);
  } else if (id === 'marmot') {
    tail.sweep(t => tint('#a06039').lerp(tint('#694136'), blend(t - .671, .258)), [[0, .013, 0, 0],
      [-.122, -.013, -.083, .047], [-.247, .004, -.142, .086], [-.339, .043, -.132, .1],
      [-.37, .129, -.107, .074], [-.346, .22, -.114, 0]]);
  } else if (id === 'bee') {
    tail.oval('#f8ad1f', [0, .026, -.044], [.151, .136, .156]);
    tail.oval('#55373a', [0, .024, -.108], [.135, .114, .106]);
    tail.oval('#ffd95c', [0, .027, -.171], [.096, .087, .093]);
  } else if (id === 'frog') {
    tail.oval('#ffce39', [0, .066, -.049], [.127, .08, .062]);
  } else {
    const striped = id === 'orange_tabby' || id === 'british_shorthair';
    const base = id === 'cow_cat' ? '#392d41' : fur;
    const tip = id === 'cow_cat' ? '#fff7e5' : bib;
    const h = id === 'british_shorthair' ? .137 : id === 'cow_cat' ? .212 : .239;
    tail.sweep(t => {
      const c = tint(base);
      if (striped) c.lerp(tint(id === 'orange_tabby' ? '#ca571c' : '#536381'), blend(cos(28 * t), .62));
      return c.lerp(tint(tip), blend(t - (id === 'beagle' ? .697 : .839), .034));
    }, [[0, .018, -.003, 0], [-.127, -.013, -.089, .05], [-.259, -.043, -.105, .052],
      [-.373, -.003, -.064, .056], [-.413, h * .55, .02, .057], [-.405, h * .864, .088, .055],
      [-.369, h, .122, .046], [-.333, h + .02, .127, 0]]);
  }
}

/** 输入身体、围巾色和滚边色，制作环颈、系结和朝身后垂落的布角，无返回值。 */
function scarf(body: Part, color: string, hem: string): void {
  body.surface(40, 18, (u, v) => {
    const a = (v - .5) * PI;
    const c = tint(color).lerp(tint(hem), v > .29 && v < .408 ? 1 : 0);
    return [.217 * cos(a) * sin(u), .397 + .056 * sin(a) - .009 * cos(u) * cos(a),
      .018 + .196 * cos(a) * cos(u), c.multiplyScalar(.86 + .14 * v)];
  });
  body.oval(color, [.128, .402, -.137], [.079, .053, .064]);
  for (const i of [-1, 1]) {
    const x = .124 + .049 * i;
    body.sweep(color, [[.14, .42, -.13, .019], [.146, .377, -.169, .043, .024],
      [x, .319, -.192, .04, .021], [x + .031 * i, .257 - i * .027, -.187, .031, .019],
      [x + .04 * i, .225 - i * .027, -.176, 0]]);
    body.oval(hem, [x + .027 * i, .275 - i * .027, -.19], [.036, .009, .024], [0, 0, i * .427]);
  }
}

/** 输入身体、领巾色和饰边色，制作带弧度的三角巾，无返回值。 */
function kerchief(body: Part, color: string, hem: string): void {
  scarf(body, color, color);
  // 布面自下而上展开。沿两侧的折边直接着色，侧看的时候滚边不会悬在布外。
  body.surface(56, 25, (u, t) => {
    const x = .168 * sin(u) * t;
    const z = .178 + .018 * sin(t * PI) - .058 * (x / .168) ** 2 + .029 * cos(u) * sin(t * 1.88);
    const edge = t * (1 - abs(sin(u)));
    const c = tint(color).lerp(tint(hem), blend(.091 - edge, .05) * blend(edge - .024, .021));
    return [x, .259 + .149 * t, z, c];
  });
}

/** 输入身体与主色，制作两根背带、背上的翻盖包和压扣，无返回值。 */
function satchel(body: Part, color: string): void {
  body.oval(color, [0, .32, -.183], [.149, .133, .073], [0, 0, 0], .66);
  body.oval('#d37b3f', [0, .369, -.219], [.155, .072, .049], [0, 0, 0], .64);
  body.oval(brown, [0, .306, -.257], [.03, .052, .015], [0, 0, 0], .66);
  body.oval(gold, [0, .308, -.27], [.019, .019, .01]);
  for (const s of [-1, 1]) {
    body.oval(color, [s * .127, .329, .121], [.024, .101, .024], [0, 0, -.181 * s]);
    body.oval(gold, [s * .126, .293, .142], [.017, .016, .006]);
  }
}

/** 输入动物与身体，在胸前及背部塑造各自的服装、口袋与小物，无返回值。 */
function outfit({ species: id, fur, bib, trim }: Pet, body: Part): void {
  const bird = id === 'penguin' || id === 'puffin' || id === 'owl' || id === 'whale';
  // 沿同一圈腰围收口，肚皮、雨衣和条纹随躯干弯曲，避免两层椭球在侧面相互穿插。
  const coat = tint(id === 'panda' ? trim : id === 'frog' ? '#ffca2f' : fur), chest = tint(bib);
  body.surface(56, 32, (u, v) => {
    const a = (v - .5) * PI, r = cos(a) * (1 - .092 * sin(a)), y = .303 + .183 * sin(a);
    const x = (bird ? .208 : .191) * r * sin(u), z = .171 * r * cos(u);
    const c = coat.clone();
    if (id === 'frog') c.lerp(tint(fur), blend(.216 - y, .025));
    else if (id === 'bee') c.lerp(tint(trim), blend(.027 - abs(abs(y - .319) - .051), .019));
    else if (id === 'bunny') c.lerp(tint(trim), blend(.361 - y, .013));
    else if (id !== 'panda') {
      const patch = 1 - (x / (bird ? .169 : .151)) ** 2 - ((y - .287) / .136) ** 2;
      c.lerp(chest, blend(patch, .27) * blend(z - .033, .043));
    }
    if (id === 'marmot') c.lerp(tint(trim), blend(.326 - y, .012));
    return [x, y, z, c.multiplyScalar(.81 + .19 * v)];
  });
  switch (id) {
    case 'orange_tabby':
    case 'penguin':
      scarf(body, trim, milk);
      body.oval(trim, [.097, .339, .184], [.05, .105, .028], [0, .32, .311], .69);
      for (let i = 0; i < 2; i++) body.oval(milk, [.108 + .008 * i, .284 - .021 * i, .18], [.051, .007, .028], [0, .32, .311]);
      body.oval(milk, [.132, .234, .181], [.045, .042, .036]);
      break;
    case 'cow_cat':
    case 'shiba':
    case 'beagle':
      if (id === 'beagle') satchel(body, '#a8582d');
      kerchief(body, trim, id === 'shiba' ? '#88d8ff' : milk);
      if (id === 'beagle') cookie(body, [0, .351, .226], .046, false);
      else if (id === 'cow_cat') {
        for (const s of [-1, 1]) {
          body.oval(milk, [.073 * s, .37, .217], [.012, .012, .005]);
          body.oval(milk, [.038 * s, .339, .22], [.011, .011, .005]);
        }
        body.oval(milk, [0, .372, .221], [.011, .011, .005]);
      } else {
        body.oval(gold, [0, .349, .224], [.059, .016, .013]);
        for (const s of [-1, 1]) for (const j of [-1, 1]) body.oval(gold, [s * .047, .349 + j * .014, .225], [.02, .019, .013]);
      }
      break;
    case 'owl':
      for (let j = 0; j <= 2; j++) for (let i = -j; i <= j; i += 2) {
        body.oval(j === 1 ? '#e69051' : '#ffbd68', [i * .05, .252 + j * .046, .174 + j * .005 - i * i * .007],
          [.044, .041, .017], [0, i * .242, 0]);
      }
      scarf(body, trim, gold);
      break;
    case 'otter':
      scarf(body, trim, '#91f5d6');
      for (let i = -2; i <= 2; i++) body.oval(i % 2 ? '#f78d75' : '#ffba91',
        [i * .025, .322 - .005 * i * i, .204], [.024, .06, .017], [0, 0, -.473 * i]);
      body.oval(milk, [0, .284, .221], [.027, .027, .027]);
      break;
    case 'british_shorthair':
      body.oval(trim, [0, .335, -.111], [.211, .166, .091], [0, 0, 0], .81);
      body.oval(gold, [0, .243, -.125], [.207, .052, .086]);
      scarf(body, trim, gold);
      body.oval(milk, [0, .399, .024], [.227, .057, .193]);
      body.oval(gold, [0, .359, .212], [.058, .064, .023]);
      body.oval('#278ccf', [0, .359, .23], [.036, .046, .018], [0, 0, 0], 1.45);
      break;
    case 'frog':
      body.oval('#ffde52', [0, .221, .002], [.187, .027, .165]);
      body.oval(trim, [0, .404, .018], [.216, .041, .19]);
      body.oval('#ffed78', [0, .292, .163], [.084, .046, .021], [0, 0, 0], .63);
      body.oval(trim, [0, .351, .17], [.016, .016, .011]);
      break;
    case 'giant_panda':
      scarf(body, trim, '#bcdf51');
      for (const s of [-1, 1]) body.oval(s === -1 ? '#99dc4d' : '#458d35', [s * .028, .343, .203],
        [.022, .045, .016], [0, 0, -s * .925]);
      break;
    case 'panda':
      body.oval(gold, [0, .309, .16], [.007, .127, .011]);
      scarf(body, '#b02235', gold);
      for (let i = 0; i < 2; i++) {
        const y = .341 - i * .062;
        body.oval(gold, [0, y, .169], [.06, .009, .012]);
        for (const s of [-1, 1]) body.oval('#ffe48a', [s * .039, y, .171], [.014, .014, .014]);
      }
      break;
    case 'red_fox':
    case 'fennec':
      scarf(body, trim, gold);
      for (const s of [-1, 1]) body.oval(trim, [.062 * s, .351, .162], [.032, .097, .029], [0, .32 * s, -.816 * s]);
      body.oval(gold, [0, .302, .199], [.043, .051, .02], [0, 0, 0], 1.47);
      body.oval(id === 'red_fox' ? '#fc5438' : '#4deec7', [0, .302, .216], [.024, .031, .012], [0, 0, 0], 1.47);
      break;
    case 'dragon':
      for (let i = 0; i < 3; i++) {
        body.oval(gold, [0, .245 + .059 * i, .147], [.106, .041, .039]);
        body.oval(bib, [0, .257 + .059 * i, .152], [.102, .038, .038]);
        body.oval(gold, [0, .272 + i * .067, -.171], [.037, .046, .053]);
      }
      for (const s of [-1, 1]) body.sweep(gold, [[0, .386, .2, .009], [s * .099, .401, .137, .011],
        [s * .169, .413, .038, .01], [s * .134, .42, -.061, 0]]);
      body.oval('#189f93', [0, .391, .2], [.049, .05, .044]);
      body.oval('#a8ffed', [-.017, .405, .237], [.011, .01, .006]);
      break;
    case 'bunny':
      body.oval('#ffdbd7', [0, .221, .008], [.217, .064, .196]);
      body.oval(trim, [0, .267, .004], [.21, .087, .188]);
      body.oval('#ffcfbf', [0, .333, .003], [.195, .024, .176]);
      for (const s of [-1, 1]) body.oval(milk, [s * .058, .386, .142], [.067, .041, .025], [0, s * .331, .186 * s]);
      body.sweep('#ff892e', [[-.025, .259, .194, 0], [.001, .312, .198, .03, .016],
        [.014, .354, .2, .034, .021], [.019, .364, .2, 0]]);
      for (const s of [-1, 1]) body.oval('#66ac52', [.02 + s * .018, .375, .199], [.014, .033, .009], [0, 0, -.719 * s]);
      break;
    case 'bee':
      for (const s of [-1, 1]) {
        body.oval('#c2f9ff', [s * .223, .392, -.18], [.096, .178, .049], [.297, 0, -.884 * s]);
        body.oval('#99e9f1', [s * .211, .281, -.173], [.071, .121, .041], [.281, 0, -1.62 * s]);
        body.oval(milk, [s * .277, .432, -.201], [.019, .054, .009], [0, 0, -.899 * s]);
      }
      break;
    case 'whale':
    case 'puffin':
      kerchief(body, trim, milk);
      for (const s of [-1, 1]) body.oval('#f75451', [.03 * s, .345, .229], [.027, .048, .012], [0, 0, s * .547]);
      break;
    case 'marmot':
      body.oval(trim, [0, .298, 0], [.197, .039, .178]);
      for (const s of [-1, 1]) {
        body.oval(trim, [.109 * s, .354, .126], [.024, .096, .022], [0, 0, -.253 * s]);
        body.oval(gold, [.098 * s, .329, .156], [.016, .016, .011]);
      }
      body.oval('#90c35d', [0, .273, .181], [.063, .042, .016], [0, 0, 0], .69);
      break;
  }
}

/** 输入动物与部件网格，组装肩部以下的造型，无返回值。 */
export function animalBody(p: Pet, { body, arm, feet, tail }: Parts): void {
  limbs(p, arm, feet);
  outfit(p, body);
  plume(p, tail);
  // 托腮和托下巴时肘部前移，以圆肩衔接弯起的前臂，侧看仍能看到肩关节。
  if (p.species === 'orange_tabby' || p.species === 'otter' || p.species === 'frog') {
    for (const s of p.species === 'frog' ? [1] : [-1, 1]) {
      body.oval(p.fur, [s * .156, .388, .115], [.075, .084, .094], [-.477, 0, 0]);
    }
  }
}
