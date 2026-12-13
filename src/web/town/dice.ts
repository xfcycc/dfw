import {
  CircleGeometry, Color, Group, InstancedMesh, Mesh, MeshPhongMaterial, Object3D, ShaderMaterial, Vector3,
  type Material,
} from 'three';
import { playDiceImpact } from '../audio';
import { dieModel, grassY, type primitives, release, roofSites, station, wheelRim } from './models';
import { landmark } from './landmarks';
import { surfaces, type Toss } from './throw';

/** 输入共用几何体和材质，返回岛上建筑、骰子和世界空间中的接触反馈。 */
export function createTownDie(shapes: ReturnType<typeof primitives>, material: Material) {
  const village = new Group();
  const buildings = {
    clock: station().group(shapes, material),
    beacon: landmark('beacon').group(shapes, material),
    lodge: landmark('lodge').group(shapes, material),
    bakery: landmark('bakery').group(shapes, material),
  };
  village.add(...Object.values(buildings));
  let building = buildings.clock;
  /** 输入岛半径，按投掷解算共用的坐标布置常驻建筑，无返回值。 */
  function arrange(radius: number): void {
    for (const site of roofSites(radius)) {
      const model = buildings[site.kind];
      model.position.set(site.x, grassY, site.z);
      model.rotation.set(0, site.yaw, 0, 'YXZ');
      model.scale.setScalar(site.scale);
    }
  }
  const stage = new Group(), spin = new Group();
  const enamel = new MeshPhongMaterial({ specular: '#504637', shininess: 38 });
  const die = dieModel().group(shapes, enamel, false);
  spin.add(die);
  // 在原屋面上投出随骰子靠近而加深的接触阴影，离开屋檐后随建筑的回摆一起淡出。
  const contact = new Mesh(shapes.roof, new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { center: { value: new Vector3() }, weight: { value: 0 } },
    vertexShader: `
      varying vec3 pos;
      void main() {
        pos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 pos;
      uniform vec3 center;
      uniform float weight;
      void main() {
        float d = length(pos - center);
        gl_FragColor = vec4(.028, .007, .003, weight * (1. - smoothstep(.04, .61, d)));
        #include <colorspace_fragment>
      }`,
  }));
  // 接触阴影贴住骰子的圆角方形底面，离地后边缘随高度变软。
  const dieShadow = new Mesh(new CircleGeometry(.84, 36).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { lift: { value: 0 } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float lift;
      void main() {
        vec2 q = abs(p) - .36;
        float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .14;
        float shade = 1. - smoothstep(-.04 - lift * .31, .16 + lift * .24, edge);
        shade *= 1. - smoothstep(.68, .84, length(p));
        gl_FragColor = vec4(.008, .021, .033, shade * (.68 - lift * .32));
        #include <colorspace_fragment>
      }`,
  }));
  const dust = new InstancedMesh(shapes.peg, material, 12);
  dust.frustumCulled = false;
  const part = new Object3D(), edge = new Vector3(), local = new Vector3(), up = new Vector3(0, 1, 0);
  stage.add(spin, dieShadow, dust);
  let started = -1, sounded = -1;

  /** 输入本次轨迹和帧时间，按每次接触更新骰子、屋顶回弹、碰撞声和碎屑，无返回值。 */
  function paint(toss: Toss | null, now: number): void {
    stage.visible = !!toss;
    contact.visible = false;
    building.rotation.x = building.rotation.z = 0;
    building.position.y = grassY;
    if (!toss) return;
    const { start, duration, site, frames, hits, face } = toss;
    if (started !== start) {
      started = start;
      sounded = -1;
      stage.position.set(site.x, grassY, site.z);
      stage.scale.setScalar(site.scale);
      stage.rotation.y = site.yaw;
      die.quaternion.copy(face);
    }
    const elapsed = Math.max(0, now - start);
    const elapsedFrames = Math.min(1, elapsed / duration) * (frames.length - 1);
    // 接近每个空中接触点时短暂减速。两次命中之间恢复正常速度，不延后落地。
    const target = toss.second && elapsedFrames > hits[1].frame - 33 ? hits[1] : hits[0];
    const delta = elapsedFrames - target.frame;
    const index = elapsedFrames - delta * .56 * Math.max(0, 1 - (delta / 33) ** 2) ** 2;
    const a = frames[Math.floor(index)], b = frames[Math.ceil(index)];
    const fraction = index % 1;
    const end = toss.retreat ? Math.min(1, Math.max(0, (now - toss.retreat) / 210)) : 0;
    const scale = 1 - end * end;
    spin.quaternion.slerpQuaternions(a.q, b.q, fraction);
    spin.position.lerpVectors(a.p, b.p, fraction);
    spin.position.y *= scale;
    spin.scale.setScalar(scale);
    spin.visible = dieShadow.visible = scale > 0;
    const lift = Math.min(1, Math.max(0, spin.position.y - .5) / 2.36);
    dieShadow.position.set(spin.position.x + .028, .007, spin.position.z - .02);
    edge.set(1, 0, 0).applyQuaternion(spin.quaternion);
    if (Math.abs(edge.y) > .91) edge.set(0, 0, 1).applyQuaternion(spin.quaternion);
    dieShadow.rotation.y = Math.atan2(-edge.z, edge.x);
    dieShadow.scale.setScalar(scale * (1 + lift * .36));
    dieShadow.material.uniforms.lift.value = lift;

    const sinceRoof = delta * duration / (frames.length - 1);
    if (target.kind !== 'wheel' && target.kind !== 'grass' && sinceRoof > -125 && sinceRoof < 460) {
      // 轨迹以第一栋楼为原点。将两次接触分别映射到被撞的屋面，建筑回摆时阴影一同移动。
      building = buildings[target.kind];
      if (contact.parent !== building) {
        const roof = surfaces[target.kind];
        contact.position.y = roof.peak - roof.height / 2;
        contact.scale.set(roof.width, roof.height, roof.width);
        building.add(contact);
      }
      building.worldToLocal(stage.localToWorld(local.copy(target.p)));
      contact.visible = sinceRoof < 125;
      contact.material.uniforms.center.value.copy(local).sub(contact.position).divide(contact.scale);
      contact.material.uniforms.weight.value = .53 * (1 - Math.abs(sinceRoof) / 125);
      const recoil = Math.exp(-sinceRoof / 119) * Math.sin(Math.max(0, sinceRoof) * .035) * Math.min(1, target.speed / 7);
      building.rotation.x = -.052 * recoil;
      building.rotation.z = local.x * .21 * recoil;
      // 积木围绕底座回摆，受力一侧轻微下沉，墙砖和凸点保持刚性。
      building.position.y -= building.scale.y * .052 * Math.abs(recoil);
    }
    const hitIndex = hits.findLastIndex(h => h.frame <= index);
    dust.visible = hitIndex >= 0;
    if (hitIndex < 0) return;
    const hit = hits[hitIndex], kind = hit.kind, grass = kind === 'grass', wheel = kind === 'wheel';
    const age = elapsed - duration * hit.frame / (frames.length - 1);
    if (sounded < hitIndex) {
      sounded = hitIndex;
      if (age < 125) playDiceImpact(kind, hit.speed);
      const colors = grass ? ['#6eb538', '#caf16c', '#ffdd89'] : wheel ? ['#ffae15', '#ffffd7', '#72ecff']
        : [surfaces[kind].color, '#ffb536', '#ffefe4'];
      for (let i = 0; i < dust.count; i++) dust.setColorAt(i, new Color(colors[i % 3]));
      dust.instanceColor!.needsUpdate = true;
    }
    const u = age / (grass ? 285 : 360);
    dust.visible = u < 1;
    if (!dust.visible) return;
    const strength = Math.min(1, hit.speed / 7);
    for (let i = 0; i < dust.count; i++) {
      const angle = i * 2.4;
      const spread = (.13 + (wheel ? 1.83 : 1.1) * u + i % 5 * .089 * u) * strength;
      const rise = u * (1 - u) * (1.24 + i % 4 * .38) * strength;
      // 碎屑沿实际坡面向外散开。座舱受力时沿半径飞出短促的亮片。
      if (wheel) {
        part.position.set(Math.cos(angle), Math.sin(angle), 0).applyAxisAngle(up, wheelRim.yaw - site.yaw);
        part.quaternion.setFromUnitVectors(up, part.position);
      } else {
        part.position.set(Math.cos(angle), 0, Math.sin(angle));
        part.rotation.set(angle, u * 6, angle + u * 5);
      }
      part.position.multiplyScalar(spread).add(hit.p);
      if (!grass && !wheel) part.position.addScaledVector(hit.normal, spread);
      part.position.y += rise - (grass ? 0 : 1.47 * u * u);
      part.scale.set(grass ? .094 : wheel ? .085 : .157, wheel ? .361 : grass ? .061 : .108, grass ? .088 : wheel ? .075 : .148)
        .multiplyScalar((1 - u) * strength);
      part.updateMatrix();
      dust.setMatrixAt(i, part.matrix);
    }
    dust.instanceMatrix.needsUpdate = true;
  }

  /** 无入参，回收投骰专用资源，共用材质和模型由棋盘释放。 */
  function dispose(): void {
    release(stage);
    release(village);
    contact.material.dispose();
    enamel.dispose();
    dieShadow.geometry.dispose();
    dieShadow.material.dispose();
  }
  return { village, stage, arrange, paint, dispose };
}
