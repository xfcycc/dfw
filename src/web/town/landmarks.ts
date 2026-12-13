import { Models } from './models';

/** 屋面与投骰共用的局部尺寸，峰高从地面起算，正面朝向 +Z。 */
export const roofs = {
  beacon: { width: 1.04, height: .59, peak: 2.36, color: '#187bc7' },
  lodge: { width: 1.4, height: .61, peak: 1.65, color: '#128567' },
  bakery: { width: 1.32, height: .464, peak: 1.44, color: '#e75487' },
};
const cream = '#fff2d7', gold = '#ffbe2d', wood = '#945032', ink = '#234561';

/** 输入塔身和檐口高度，搭出红白航标、环形护栏和八面灯室，无返回值。 */
function beacon(model: Models, eave: number): void {
  model.add('taper', cream, 0, .6, 0, .77, 1.2);
  for (const y of [.15, .596, 1.042]) model.add('drum', '#ef5142', 0, y, 0, .807 - y * .23, .204);
  model.add('soft', ink, 0, .218, .35, .236, .431, .084);
  model.add('soft', '#3385b8', 0, .206, .39, .178, .343, .034);
  model.add('round', gold, .058, .213, .413, .046);
  model.add('soft', '#b6a29a', 0, .037, .464, .351, .074, .155);
  const port = new Models();
  port.add('round', ink, 0, .819, .295, .16, .16, .047);
  port.add('hoop', gold, 0, .819, .317, .162);
  for (let i = 0; i < 4; i++) model.place(port, 0, 0, 0, i * Math.PI / 2);
  model.add('rim', ink, 0, 1.194, 0, .969, .089);
  model.add('hoop', ink, 0, 1.39, 0, 1.045, 1.045, .36, Math.PI / 2);
  model.add('rim', '#ffae1b', 0, 1.49, 0, .615, .509);
  model.add('rim', '#fff588', 0, 1.513, 0, .631, .324);
  model.add('rim', '#ffffd7', 0, 1.524, 0, .643, .156);
  for (let i = 0; i < 8; i++) {
    const angle = (i + .5) * Math.PI / 4, x = Math.sin(angle), z = Math.cos(angle);
    model.add('drum', ink, x * .457, 1.31, z * .457, .031, .167);
    model.add('drum', ink, x * .321, 1.49, z * .321, .045, .543);
  }
  model.add('rim', ink, 0, eave - .033, 0, .886, .082);
  for (const side of [-1, 1]) {
    model.add('leaf', '#9c9fa8', side * .439, .109, -.064, .32, .258, .293);
    model.flowers(side * .386, 0, .233, gold);
  }
}

/** 输入旅店模型和檐口高度，为四面木梁配上暖窗、阳台与花箱，无返回值。 */
function lodge(model: Models, eave: number): void {
  model.add('soft', '#ffdb9e', 0, eave / 2, 0, .991, eave, .991);
  for (const y of [.047, .498, eave - .042]) model.add('box', wood, 0, y, 0, 1.065, .09, 1.065);
  const wall = new Models();
  for (const side of [-1, 1]) {
    wall.add('box', wood, side * .467, .53, .493, .068, .97, .069);
    wall.add('box', wood, side * .073, .765, .499, .043, .465, .034, 0, 0, -side * .31);
    for (const y of [.278, .747]) {
      const x = side * .309;
      wall.add('soft', wood, x, y, .5, .215, .267, .046);
      wall.add('box', '#ffed77', x, y, .527, .153, .19, .018);
      wall.add('box', wood, x, y, .539, .021, .202, .015);
      wall.add('box', wood, x, y, .539, .16, .022, .016);
    }
    wall.add('box', '#c56c3c', side * .309, .584, .545, .265, .124, .114);
    wall.flowers(side * .309 - .045, .589, .551, '#ee4549');
  }
  for (let i = 0; i < 4; i++) model.place(wall, 0, 0, 0, i * Math.PI / 2);
  model.add('soft', wood, 0, .232, .511, .273, .45, .047);
  model.add('soft', '#227568', 0, .226, .54, .199, .375, .037);
  model.add('round', gold, .068, .202, .564, .042);
  model.add('box', '#db9863', 0, .045, .604, .393, .09, .19);
  model.pine(-.644, 0, .163, .526);
  model.pine(.635, 0, -.11, .619);
}

/** 输入甜品屋和檐口高度，在条纹篷下布置蛋糕橱窗、樱桃招牌和花丛，无返回值。 */
function bakery(model: Models, eave: number): void {
  const berry = '#bf3668', mint = '#359c98';
  model.add('soft', '#ffdaa7', 0, eave / 2, 0, .895, eave, .895);
  model.add('soft', mint, 0, .077, 0, .95, .154, .95);
  const shop = new Models();
  shop.add('soft', mint, -.146, .34, .45, .518, .397, .05);
  shop.add('box', '#a8edec', -.146, .344, .48, .452, .33, .024);
  shop.add('soft', cream, -.146, .207, .499, .546, .065, .166);
  for (let i = 0; i < 3; i++) {
    const x = -.291 + i * .146, y = i === 1 ? .362 : .321;
    shop.add('drum', i === 1 ? '#bc6454' : '#fa85a1', x, (.24 + y) / 2, .517, .131, y - .24);
    shop.add('round', cream, x, y, .517, .138, .079, .134);
    shop.add('round', '#e23844', x, y + .041, .517, .055);
  }
  shop.add('soft', berry, .264, .278, .46, .242, .549, .052);
  shop.add('soft', '#b8f9e9', .264, .371, .491, .172, .217, .029);
  shop.add('round', gold, .327, .207, .5, .037);
  for (let i = -4; i <= 4; i++) {
    const color = i % 2 ? cream : '#ff7393';
    shop.add('box', color, i * .11, .621, .535, .11, .056, .257, .34);
    shop.add('round', color, i * .11, .559, .643, .116, .121, .062);
  }
  shop.add('soft', cream, 0, .804, .451, .566, .251, .071);
  shop.add('taper', '#cb7243', 0, .778, .496, .163, .098, .074, Math.PI);
  shop.add('round', '#ff7f98', 0, .836, .497, .182, .094, .081);
  shop.add('round', berry, .019, .89, .5, .068);
  for (const side of [-1, 1]) shop.add('leaf', gold, side * .182, .804, .491, .062, .092, .035);
  for (let i = 0; i < 4; i++) model.place(shop, 0, 0, 0, i * Math.PI / 2);
  for (const x of [-.528, .411]) model.flowers(x, 0, .43, '#ff4561');
}

/** 输入岛上地标类型，返回以地面为原点的建筑，瓦线沿四个实际碰撞坡面排列。 */
export function landmark(kind: 'beacon' | 'lodge' | 'bakery'): Models {
  const model = new Models();
  const { width, height, peak, color } = roofs[kind];
  const eave = peak - height;
  if (kind === 'beacon') beacon(model, eave);
  else if (kind === 'lodge') lodge(model, eave);
  else bakery(model, eave);
  model.add('roof', color, 0, peak - height / 2, 0, width, height, width);
  const slope = new Models(), span = width * .71 / Math.SQRT2;
  const trim = kind === 'beacon' ? '#75d7f5' : kind === 'lodge' ? '#59b77a' : '#ffabbe';
  for (let i = 1; i <= 4; i++) {
    const z = span * i / 4, y = peak - height * i / 4;
    slope.add('box', trim, 0, y, z, 2 * z - .018, .022, .024, -Math.atan2(span, height));
  }
  for (let i = 0; i < 4; i++) model.place(slope, 0, 0, 0, i * Math.PI / 2);
  return model;
}
