import { Mesh, MeshBasicMaterial, MeshPhongMaterial, type BufferGeometry, type Group, type Material } from 'three';
import type { Animal, Pet } from './figureLooks';
import { Part, parts } from './animalParts';
import { animalFace } from './animalFaces';
import { animalEars } from './animalEars';
import { animalBody, bamboo } from './animalBody';
import { magePose, nuomi } from './nuomi';
import { redPanda } from './redPanda';

/** 输入造型和画质，返回已按活动部位合并的几何与眨眼高度。 */
function sculpt(p: Pet, compact: boolean) {
  const pieces = parts(compact);
  let eyeY: number, grip: BufferGeometry | undefined;
  if (p.species === 'cat') {
    ({ eyeY, grip } = nuomi(p, pieces));
  } else if (p.species === 'red_panda') {
    eyeY = redPanda(pieces);
  } else {
    eyeY = animalFace(p, pieces);
    animalEars(p, pieces.head);
    animalBody(p, pieces);
  }
  let twig: BufferGeometry | undefined;
  if (p.species === 'giant_panda') {
    const branch = new Part(compact);
    bamboo(branch);
    twig = branch.geometry();
  }
  const { head, eyes, lids, body, arm, feet, tail } = pieces;
  // 糯米的虹膜自带高光，避免正对阳光时盖住瞳孔。材质随各档模型缓存及回收。
  const iris = grip && new MeshBasicMaterial({ vertexColors: true });
  const fur = grip && new MeshPhongMaterial({ vertexColors: true, specular: '#2a2036', shininess: 16 });
  return { eyeY, iris, fur, shapes: { head: head.geometry(), eyes: eyes.geometry(), lids: lids.geometry(), body: body.geometry(),
    arm: arm.geometry(), feet: feet.geometry(), tail: tail.geometry(), twig, grip } };
}

const cache = new WeakMap<BufferGeometry, Map<string, ReturnType<typeof sculpt>>>();

/** 输入外观、场景几何、公共材质与近景开关，按需复用几何，单独返回每人的活动网格。 */
export function animal(p: Pet, owner: BufferGeometry, material: Material, showcase: boolean) {
  const collection = cache.get(owner) ?? new Map<string, ReturnType<typeof sculpt>>();
  if (!cache.has(owner)) {
    cache.set(owner, collection);
    owner.addEventListener('dispose', () => {
      for (const item of collection.values()) {
        for (const shape of Object.values(item.shapes)) shape?.dispose();
        item.iris?.dispose();
        item.fur?.dispose();
      }
      cache.delete(owner);
    });
  }
  const key = p.species + (showcase ? ':large' : ':small');
  let item = collection.get(key);
  if (!item) {
    item = sculpt(p, !showcase);
    collection.set(key, item);
  }
  const { eyeY, shapes, iris, fur } = item;
  /** 输入几何体、投影开关和表面材质，返回可独立运动的网格。 */
  function piece(geometry: BufferGeometry, casts = showcase, finish: Material = fur ?? material) {
    const mesh = new Mesh(geometry, finish);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    return mesh;
  }
  const left = piece(shapes.grip ?? shapes.arm);
  if (shapes.twig) {
    const stem = piece(shapes.twig);
    stem.position.set(0, -.045, .031);
    left.add(stem);
  }
  return { head: piece(shapes.head), eyes: piece(shapes.eyes, false, iris), lids: piece(shapes.lids, false), eyeY,
    body: piece(shapes.body), hand: piece(shapes.arm), left, feet: piece(shapes.feet), tail: piece(shapes.tail) };
}

/** 输入动物和头、手、尾关节，返回动作更新函数。右爪保留作发牌和施法时的出发点。 */
export function gestures(id: Animal, head: Group, hand: Group, left: Group, tail: Group) {
  if (id === 'cat') return magePose(head, hand, left, tail);
  const bird = id === 'penguin' || id === 'puffin' || id === 'owl' || id === 'whale';
  const cheeks = id === 'orange_tabby' || id === 'otter';
  let idle = 1, last = 0;
  /** 输入秒数、待机开关、跳跃高度、挥手强度和动作占用，调整姿势，返回额外的合眼程度。 */
  return (time: number, k: number, jump: number, wave: number, busy: boolean): number => {
    // 松开捧脸的爪子再去走格或施法。特效结束时缓缓收回，避免逐帧重设导致瞬移。
    const dt = Math.max(0, time - last);
    last = time;
    idle = busy ? Math.max(0, idle - dt * 10) : Math.min(1, idle + dt * 4.5);
    const hold = idle * Math.max(0, 1 - 1.3 * wave - 4 * jump);
    const t = time + head.id * .39;
    const beat = Math.sin(2.16 * t) * k * hold;
    const lift = Math.max(0, Math.sin(1.47 * t)) ** 6 * k * hold;
    hand.position.set(.17, .385, .07 + wave * .043);
    left.position.set(-.17, .385, .07);
    hand.rotation.y = -.42 * wave;
    hand.rotation.z -= .291 * wave;
    hand.rotation.x -= .31 * k * (1 - wave);
    left.rotation.x -= .31 * k;
    if (cheeks) {
      const rise = (.084 + .008 * beat) * hold;
      hand.position.set(.17, .385 + rise, hand.position.z + .11 * hold);
      left.position.set(-.17, .385 + rise, .07 + .11 * hold);
      hand.rotation.x -= (2.069 - .31 * k) * hold;
      left.rotation.x -= (2.069 - .31 * k) * hold;
      if (id === 'orange_tabby') {
        const doze = Math.max(0, Math.sin(.95 * t)) ** 2 * k * hold;
        head.rotation.x += doze * .098;
        return 1.42 * doze;
      }
      head.rotation.y += .122 * beat;
    } else if (id === 'frog') {
      hand.position.y += .059 * hold;
      hand.position.z += .091 * hold;
      hand.rotation.x -= (1.53 - .31 * k) * hold;
      hand.rotation.z -= 1.32 * hold;
      head.rotation.z += .082 * beat;
    } else if (id === 'giant_panda') {
      left.rotation.x = -.83 + jump * .23 - .116 * lift;
      left.rotation.z = .067 - .153 * wave;
      head.rotation.z += lift * .107;
    } else if (id === 'panda') {
      hand.rotation.z -= 1.369 * hold;
      left.rotation.z += 1.369 * hold;
      hand.rotation.x -= (.704 - .31 * k + .259 * lift) * hold;
      left.rotation.x -= (.704 - .31 * k + .259 * lift) * hold;
      hand.position.z += .061 * hold;
      left.position.z += .061 * hold;
      head.rotation.x += .092 * lift;
    } else if (bird || id === 'bee') {
      const flap = (id === 'owl' ? .16 : .31) * hold + .322 * lift + jump;
      hand.rotation.z += flap;
      left.rotation.z -= flap;
      if (id === 'owl') head.rotation.y += .339 * beat;
      else head.rotation.z -= .057 * beat;
    } else if (id === 'shiba' || id === 'beagle') {
      head.rotation.z += (id === 'beagle' ? .159 : .073) * beat;
      head.rotation.x += .087 * lift;
      tail.rotation.z *= .49;
    } else if (id === 'cow_cat') {
      hand.rotation.x -= 1.35 * lift;
      hand.rotation.z += .61 * lift;
      head.rotation.z += .117 * lift;
    } else if (id === 'red_fox' || id === 'fennec' || id === 'british_shorthair') {
      head.rotation.z += (id === 'fennec' ? .13 : .064) * beat;
      tail.rotation.z *= .53;
      left.rotation.x -= lift * .714;
    } else {
      const peek = id === 'dragon' ? .75 * lift : 1.34 * lift;
      hand.rotation.x -= peek;
      left.rotation.x -= peek;
      if (id === 'bunny') head.rotation.z += .105 * beat;
      tail.rotation.z = .51 * tail.rotation.z - lift * .119;
    }
    return 0;
  };
}
