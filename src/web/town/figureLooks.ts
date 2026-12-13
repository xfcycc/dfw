import type { AvatarId } from '../../shared/avatars';
import type { FigureId } from './figurePool';

type Hair = 'crop' | 'swept' | 'waves' | 'bob' | 'tuft' | 'bun' | 'buns' | 'ponytail' | 'pigtails' | 'braid' | 'long' | 'curls' | 'fade' | 'quiff' | 'mohawk' | 'bald';
type Hat = 'goggles' | 'witch' | 'pirate' | 'space' | 'band' | 'phones' | 'elf' | 'chef' | 'detective'
  | 'mask' | 'cap' | 'bow' | 'flower' | 'sailor' | 'beret' | 'pilot' | 'shell' | 'sun' | 'glasses' | 'beanie'
  | 'leaf' | 'crown' | 'earmuffs' | 'star' | 'jet' | 'swim' | 'sides' | 'butterfly' | 'clips' | 'visor' | 'flame' | 'lotus'
  | 'pearl' | 'pom' | 'wings' | 'sprout' | 'plume' | 'lantern' | 'feather' | 'ribbons' | 'snow' | 'cloud' | 'stripe';
type Coat = 'jacket' | 'dress' | 'suit' | 'robe' | 'sailor' | 'overalls' | 'cape' | 'jersey' | 'hoodie' | 'mermaid' | 'flight' | 'vest';
type Mood = 'grin' | 'calm' | 'bold' | 'wink' | 'sweet' | 'sleepy' | 'laugh';
export type Animal = 'red_panda' | 'cat' | 'orange_tabby' | 'cow_cat' | 'penguin' | 'shiba' | 'owl' | 'otter' | 'british_shorthair'
  | 'frog' | 'beagle' | 'giant_panda' | 'red_fox' | 'panda' | 'dragon' | 'bunny'
  | 'bee' | 'fennec' | 'whale' | 'puffin' | 'marmot';

export interface Person {
  kind: 'person';
  cut: Hair;
  hair: string;
  hat: Hat;
  coat: Coat;
  fabric: string;
  trim: string;
  iris: string;
  mood: Mood;
}
export interface Pet {
  kind: 'animal';
  species: Animal;
  fur: string;
  bib: string;
  trim: string;
  iris: string;
  glint: string;
}
type Look = Person | Pet | { kind: 'machine'; garden: boolean };

/** 输入发型、发色、头饰、衣型、主色、饰边、眼色和表情，返回固定外观。席位色另加在棋托与袖扣上。 */
function person(cut: Hair, hair: string, hat: Hat, coat: Coat, fabric: string, trim: string, iris = '#804326', mood: Mood = 'grin'): Person {
  return { kind: 'person', cut, hair, hat, coat, fabric, trim, iris, mood };
}

/** 输入动物、毛色、面颊、衣饰及虹膜的两级色调，返回该动物的配色。 */
function pet(species: Animal, fur: string, bib: string, trim: string, iris: string, glint: string): Pet {
  return { kind: 'animal', species, fur, bib, trim, iris, glint };
}

// 房间里的原创人物和动物，供大厅、棋盘和图鉴统一使用。
const portraits = {
  explorer: person('tuft', '#ffbd36', 'goggles', 'jacket', '#197c90', '#fcab29', '#1f94bd', 'grin'),
  robot: { kind: 'machine', garden: false },
  wizard: person('waves', '#e6ceff', 'witch', 'cape', '#65439c', '#f085ce', '#9250be', 'sweet'),
  pirate: person('curls', '#473129', 'pirate', 'vest', '#891e38', '#ffbd3e', '#79422a', 'laugh'),
  astronaut: person('bob', '#823686', 'space', 'flight', '#fff4de', '#1298b1', '#753020', 'grin'),
  red_panda: pet('red_panda', '#ed782f', '#fff2d6', '#52d5b5', '#ae5226', '#ffbd48'),
  cat: pet('cat', '#353149', '#fff3db', '#e4484c', '#178c6c', '#c4f362'),
  orange_tabby: pet('orange_tabby', '#ffad48', '#fff0cf', '#fb7527', '#ad5c1f', '#ffd35a'),
  cow_cat: pet('cow_cat', '#fffaf0', '#fff5df', '#c43359', '#13879e', '#79f7e9'),
  penguin: pet('penguin', '#304368', '#fff5e6', '#ffb42e', '#225eab', '#69e4ff'),
  shiba: pet('shiba', '#df762f', '#fff4d8', '#2876de', '#8b3e29', '#ffb740'),
  owl: pet('owl', '#603875', '#ffe0a5', '#55377d', '#b65418', '#ffe342'),
  otter: pet('otter', '#b47144', '#ffe5bb', '#23b7aa', '#825036', '#f5af57'),
  british_shorthair: pet('british_shorthair', '#8394b1', '#c2cede', '#384574', '#d97916', '#ffe77e'),
  frog: pet('frog', '#8ad847', '#fff4af', '#15a484', '#88632a', '#e9dc59'),
  beagle: pet('beagle', '#d9853e', '#fff3da', '#424ba6', '#9a4b29', '#ffc664'),
  giant_panda: pet('giant_panda', '#302c3e', '#fffbf0', '#68b247', '#278364', '#c4f064'),
  red_fox: pet('red_fox', '#ec6426', '#fff2d0', '#1b6564', '#d25a16', '#ffe84c'),
  swordsman: person('bun', '#302938', 'band', 'robe', '#3d5055', '#ab3547', '#53535a', 'bold'),
  cyberpunk: person('swept', '#9b6fed', 'phones', 'jacket', '#2b2551', '#23e6f0', '#ca4e92', 'wink'),
  elf: person('braid', '#9e5a31', 'elf', 'cape', '#387647', '#dfb754', '#468864', 'calm'),
  panda: pet('panda', '#252437', '#fff5e5', '#d83841', '#8a4966', '#f69684'),
  chef: person('curls', '#844630', 'chef', 'suit', '#f7eedb', '#d23338', '#8f492b', 'sweet'),
  rockstar: person('quiff', '#e65163', 'sides', 'vest', '#392946', '#e53683', '#864098', 'wink'),
  mermaid: person('waves', '#5abfe0', 'shell', 'mermaid', '#18a8aa', '#ed96bc', '#1981a9', 'sweet'),
  dragon: pet('dragon', '#ef5540', '#ffe3a0', '#ffa92c', '#078591', '#6fffd9'),
  detective: person('swept', '#693e28', 'detective', 'jacket', '#866143', '#dca15c', '#824222', 'calm'),
  bunny: pet('bunny', '#fff7ed', '#ffebdf', '#f57096', '#9c52b0', '#ffaddf'),
  ninja: person('tuft', '#242333', 'mask', 'robe', '#232941', '#bd3342', '#13a985', 'bold'),
} satisfies Partial<Record<AvatarId, Look>>;

// 保留已有造型资料。只有进入公仔池的款式需要提供建模方案。
const looks = {
  ...portraits,
  pikachu: pet('bee', '#ffbc24', '#fff0c2', '#674130', '#8a4332', '#fcb833'),
  eevee: pet('fennec', '#f6c484', '#fff3d7', '#099f9b', '#1689a9', '#8cf8e5'),
  caixukun: person('fade', '#8b8ba8', 'cap', 'jersey', '#3366bb', '#ec9534', '#44939e', 'grin'),
  su_nuannuan: person('curls', '#ee809d', 'pearl', 'dress', '#fff1eb', '#cc4e78', '#7b493d', 'sweet'),
  shana: person('bob', '#ee5b37', 'lantern', 'sailor', '#273659', '#ffb633', '#9a4c2d', 'bold'),
  doraemon: pet('whale', '#4db6ed', '#dffaff', '#2453ab', '#3b55b9', '#7becff'),
  conan: person('quiff', '#4a342a', 'pilot', 'overalls', '#2969a2', '#f0ac32', '#3376b0', 'calm'),
  kaito_kid: person('crop', '#342f47', 'sailor', 'suit', '#edf9ff', '#2f85bf', '#526da1', 'wink'),
  minato: person('swept', '#ffc349', 'wings', 'flight', '#288892', '#fff5cd', '#268aaa', 'grin'),
  kakashi: person('mohawk', '#c8d4e2', 'visor', 'jacket', '#497465', '#ef972d', '#468088', 'calm'),
  ichigo: person('fade', '#ef7b2e', 'band', 'jersey', '#392c48', '#fea73b', '#bf6523', 'bold'),
  aizen: person('waves', '#744831', 'glasses', 'vest', '#97674b', '#86d3bc', '#94673d', 'grin'),
  su_mucheng: person('braid', '#be6131', 'beret', 'overalls', '#ffeed7', '#d55741', '#754525', 'grin'),
  goku: person('crop', '#29273b', 'sun', 'sailor', '#f09b2a', '#1d8b91', '#68371c', 'laugh'),
  levi: person('fade', '#303647', 'plume', 'cape', '#244f4a', '#f2cb83', '#587385', 'bold'),
  saitama: person('bald', '#673a2d', 'phones', 'hoodie', '#e3ad42', '#25698a', '#526479', 'calm'),
  gintoki: person('curls', '#f5f1ea', 'beanie', 'jacket', '#5e99c2', '#b3ebed', '#5c64a3', 'sleepy'),
  kagura: person('bun', '#f0704c', 'flower', 'overalls', '#cc3833', '#f2ae33', '#296896', 'laugh'),
  sakura: person('bob', '#bd734b', 'butterfly', 'dress', '#da755d', '#ffd364', '#629742', 'grin'),
  madoka: person('waves', '#f69aaf', 'lotus', 'robe', '#cd5f9d', '#ffdda3', '#ba4888', 'sweet'),
  saber: person('braid', '#e6b657', 'crown', 'sailor', '#1b91ae', '#f5e9c3', '#27837b', 'calm'),
  kirito: person('tuft', '#29253c', 'jet', 'flight', '#485277', '#7bd6eb', '#616c94', 'bold'),
  asuna: person('long', '#c87846', 'feather', 'vest', '#fff1ce', '#be5957', '#844832', 'sweet'),
  rem: person('buns', '#6db7eb', 'pearl', 'jacket', '#364b80', '#e7b3d7', '#286dba', 'calm'),
  aqua: person('bob', '#64c7e2', 'swim', 'flight', '#2869a0', '#e6da51', '#237e9e', 'laugh'),
  misaka: person('ponytail', '#b16b49', 'stripe', 'jersey', '#c1925b', '#df633c', '#a05336', 'wink'),
  accelerator: person('swept', '#ebe5f6', 'earmuffs', 'vest', '#372b4b', '#cc5061', '#994952', 'bold'),
  touma: person('tuft', '#263552', 'cap', 'hoodie', '#218f95', '#fff8e6', '#3b70aa', 'grin'),
  index: person('pigtails', '#ccdae4', 'sailor', 'cape', '#daeade', '#609b74', '#569c83', 'sweet'),
  kurumi: person('curls', '#392137', 'beret', 'jacket', '#912954', '#ffbc49', '#a25235', 'wink'),
  tohka: person('ponytail', '#633998', 'jet', 'jacket', '#544aa9', '#fec561', '#8758bc', 'grin'),
  megumi: person('bob', '#634337', 'beanie', 'sailor', '#f8dfc6', '#ce616a', '#884c36', 'sweet'),
  chitoge: person('braid', '#f6c958', 'flower', 'dress', '#429fc8', '#d54149', '#348ecb', 'wink'),
  inori: person('bun', '#faa8be', 'clips', 'flight', '#efe0d9', '#bc525b', '#b45180', 'calm'),
  inuyasha: person('quiff', '#fff5df', 'flame', 'overalls', '#b8402f', '#362b4d', '#ad7a30', 'bold'),
  kosaki: person('swept', '#724438', 'bow', 'vest', '#5477a0', '#ed9274', '#8e5d3e', 'sweet'),
  kuroyukihime: person('long', '#372244', 'snow', 'cape', '#352958', '#c37eed', '#9864cd', 'calm'),
  umaru: person('waves', '#edab61', 'pom', 'hoodie', '#fb9a32', '#fff3df', '#91512d', 'laugh'),
  edward: person('bun', '#dfae44', 'goggles', 'overalls', '#99342f', '#72cfcc', '#8e611c', 'bold'),
  susu: person('pigtails', '#fad474', 'sprout', 'robe', '#fa979b', '#fce8cc', '#927151', 'sweet'),
  mashiro: person('long', '#eac582', 'beret', 'overalls', '#f7df98', '#b4485a', '#975438', 'sleepy'),
  haruhi: person('quiff', '#693321', 'ribbons', 'jersey', '#315780', '#ffc725', '#88402e', 'grin'),
  yugi: person('mohawk', '#432454', 'star', 'vest', '#573981', '#ffd043', '#8a48c3', 'bold'),
  monokuma: pet('puffin', '#273249', '#fff8e5', '#e3443d', '#326793', '#7be7ed'),
  furina: person('bun', '#e1eaff', 'cloud', 'sailor', '#25478a', '#6bc9e9', '#328cb8', 'sweet'),
  paimon: person('crop', '#f9ead9', 'wings', 'overalls', '#fc915e', '#7b80bb', '#4e6286', 'laugh'),
  zhongli: person('swept', '#513428', 'lantern', 'vest', '#775342', '#e6ad3b', '#975521', 'calm'),
  keqing: person('bob', '#a586da', 'star', 'flight', '#8762ca', '#f5c45b', '#7b49c6', 'bold'),
  ayaka: person('long', '#aebcf0', 'lotus', 'dress', '#456aa8', '#9bcdea', '#405baa', 'sweet'),
  firefly: person('braid', '#dddfd8', 'butterfly', 'jacket', '#2b9c8b', '#b1ee8c', '#0d9087', 'grin'),
  jingyuan: person('ponytail', '#d9d4c9', 'plume', 'vest', '#4b5067', '#cb5737', '#ad6526', 'calm'),
  herta: person('pigtails', '#9780b3', 'snow', 'hoodie', '#654880', '#f0c0e6', '#8050ad', 'wink'),
  ruan_mei: person('waves', '#3a353f', 'leaf', 'dress', '#23776c', '#ffc571', '#39796f', 'calm'),
  amiya: person('braid', '#854825', 'earmuffs', 'jacket', '#365776', '#55bbd5', '#3882ac', 'grin'),
  darius: person('fade', '#3d2f33', 'stripe', 'flight', '#7c3439', '#9da7c3', '#95442f', 'bold'),
  teemo: pet('marmot', '#c28758', '#ffe3ae', '#43946b', '#864629', '#ffa64a'),
  creeper: { kind: 'machine', garden: true },
  hanli: person('ponytail', '#2b2c36', 'feather', 'robe', '#326476', '#d6bb71', '#497585', 'calm'),
  tangsan: person('bun', '#304675', 'lantern', 'cape', '#335da3', '#8bdeef', '#315884', 'bold'),
  xiaowu: person('braid', '#87513b', 'pom', 'dress', '#eb7999', '#f7c496', '#ac5163', 'grin'),
} satisfies Record<FigureId, Look> & Partial<Record<AvatarId, Look>>;

/** 输入分配到的公仔标识，返回大厅、图鉴和棋盘共用的造型。 */
export function figureLook(id: FigureId): Look {
  return looks[id];
}
