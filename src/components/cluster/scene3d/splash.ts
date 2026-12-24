import {
  DynamicDrawUsage,
  TetrahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';

import type { Splashes } from '@/lib/scene/swimmers';

import { fading } from './geometry';

import type { BufferGeometry, Texture } from 'three';

/**
 * Rings, foam, drops, and mist on the water (stage-8 #340), for whatever breaks it. Each kind is one draw of a fixed
 * number of pieces: when all are out, the oldest makes room. Only the ones out are drawn, so still water costs nothing.
 */

/** How many of each there can be. */
export const MOST = { rings: 90, foam: 70, drops: 520, mist: 100 };
/** Over the highest wave; each kind has a height of its own. */
const UP = { foam: 0.08, rings: 0.1 };
const GRAVITY = 13;
/** A breath's drops and puffs of mist a second. */
const BREATH = { drops: 240, mist: 52 };
/** A drop: how see-through, its width as a share of its size, and how much longer it gets with its speed. */
const DROP = { alpha: 0.62, wide: 0.52, long: 0.6, stretch: 0.17 };

export interface SplashPaint {
  foam: string;
  'splash-foam': string;
  'splash-drop': string;
  'splash-mist': string;
}

const Y = new Vector3(0, 1, 0);

export function buildSplashes({
  paint,
  soft,
  own,
  random,
}: {
  paint: SplashPaint;
  /** A wide soft glow. */
  soft: Texture;
  own: <T extends { dispose: () => void }>(resource: T) => T;
  random: () => number;
}) {
  const matrix = new Matrix4();
  const at = new Vector3();
  const size = new Vector3();
  const turn = new Quaternion();

  /** `most` pieces that live for a while: `place` moves one on by `dt`, sets `at`, `size`, and `turn`, and says how much of it shows. */
  const pool = <Piece extends { age: number; life: number }>(
    geometry: BufferGeometry,
    look: ConstructorParameters<typeof MeshBasicMaterial>[0],
    most: number,
    place: (piece: Piece, dt: number) => number,
  ) => {
    const fade = new InstancedBufferAttribute(new Float32Array(most), 1);
    fade.setUsage(DynamicDrawUsage);
    own(geometry).setAttribute('fade', fade);
    const material = own(fading(new MeshBasicMaterial({ ...look, transparent: true, depthWrite: false })));
    const mesh = own(new InstancedMesh(geometry, material, most));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    let pieces: Piece[] = [];
    return {
      mesh,
      add: (piece: Piece) => {
        if (pieces.length >= most) pieces.shift();
        pieces.push(piece);
      },
      clear: () => {
        pieces = [];
        mesh.visible = false;
      },
      /** `shown` is how much of everything shows. */
      step: (dt: number, shown: number) => {
        let count = 0;
        pieces = pieces.filter((piece) => {
          piece.age += dt;
          if (piece.age >= piece.life) return false;
          if (piece.age < 0) return true;
          const alpha = place(piece, dt);
          if (alpha < 0) return false;
          fade.setX(count, alpha * shown);
          mesh.setMatrixAt(count++, matrix.compose(at, turn, size));
          return true;
        });
        mesh.count = count;
        mesh.visible = count > 0 && shown > 0;
        fade.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
        return pieces.length > 0;
      },
    };
  };

  interface Flat {
    age: number;
    life: number;
    x: number;
    z: number;
    from: number;
    to: number;
    alpha: number;
    angle: number;
  }
  const lie =
    (up: number) =>
    ({ age, life, x, z, from, to, alpha, angle }: Flat) => {
      const share = age / life;
      const wide = from + (to - from) * (1 - (1 - share) ** 1.8);
      at.set(x, up, z);
      size.set(wide, 1, wide);
      turn.setFromAxisAngle(Y, angle);
      return alpha * (1 - share) ** 1.3 * Math.min(1, share * 8);
    };
  const flat = (geometry: BufferGeometry) => geometry.rotateX(-Math.PI / 2);
  const foams = pool<Flat>(
    flat(new PlaneGeometry(2, 2)),
    { map: soft, color: paint['splash-foam'] },
    MOST.foam,
    lie(UP.foam),
  );
  const rings = pool<Flat>(
    flat(new RingGeometry(0.87, 1, 32)),
    { color: paint.foam },
    MOST.rings,
    lie(UP.rings),
  );

  interface Flying {
    age: number;
    life: number;
    at: Vector3;
    speed: Vector3;
    size: number;
  }
  const way = new Vector3();
  const drops = pool<Flying>(
    new TetrahedronGeometry(1, 0),
    { color: paint['splash-drop'] },
    MOST.drops,
    (piece, dt) => {
      piece.speed.y -= GRAVITY * dt;
      piece.at.addScaledVector(piece.speed, dt);
      if (piece.at.y < -0.25) {
        if (piece.size > 0.15 && random() < 0.25) splashes.ring(piece.at.x, piece.at.z, 0.1, 0.9, 0.8, 0.4);
        return -1;
      }
      const pace = piece.speed.length();
      at.copy(piece.at);
      turn.setFromUnitVectors(Y, way.copy(piece.speed).divideScalar(pace || 1));
      const wide = piece.size * DROP.wide;
      size.set(wide, piece.size * (DROP.long + pace * DROP.stretch), wide);
      return DROP.alpha;
    },
  );

  interface Puff extends Flying {
    to: number;
    alpha: number;
  }
  /** How the camera is turned: mist always faces it. */
  const facing = new Quaternion();
  const mist = pool<Puff>(
    new PlaneGeometry(1, 1),
    { map: soft, color: paint['splash-mist'] },
    MOST.mist,
    (piece, dt) => {
      const share = piece.age / piece.life;
      piece.speed.multiplyScalar(Math.exp(-1.9 * dt));
      piece.at.addScaledVector(piece.speed, dt);
      at.copy(piece.at);
      turn.copy(facing);
      size.setScalar(piece.size + (piece.to - piece.size) * Math.sqrt(share));
      return piece.alpha * (1 - share) * Math.min(1, share * 9);
    },
  );
  const spread = () => random() - 0.5;

  const splashes: Splashes = {
    ring: (x, z, from, to, life, alpha, wait = 0) => {
      rings.add({ age: -wait, life, x, z, from, to, alpha, angle: 0 });
    },
    foam: (x, z, from, to, life, alpha) => {
      foams.add({ age: 0, life, x, z, from, to, alpha, angle: random() * 6 });
    },
    drop: (x, y, z, vx, vy, vz, size) => {
      drops.add({ age: 0, life: 9, at: new Vector3(x, y, z), speed: new Vector3(vx, vy, vz), size });
    },
    /** A crown of drops, rings one after another, foam, and a little mist. */
    splash: (x, z, power, dx = 0, dz = 0) => {
      const wide = Math.sqrt(power);
      const count = Math.round(10 + 34 * power);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * 2 * Math.PI + random();
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const out = (0.9 + 2.4 * random()) * wide;
        splashes.drop(
          x + cos * 0.6 * wide,
          0,
          z + sin * 0.6 * wide,
          cos * out + dx,
          (3 + 5.5 * random()) * wide,
          sin * out + dz,
          (0.07 + 0.12 * random()) * (0.7 + 0.5 * wide),
        );
      }
      for (let i = 0; i < 3; i++)
        splashes.ring(
          x,
          z,
          0.5 * wide,
          (2.6 + i * 1.3) * wide + 0.8,
          1.5 + i * 0.35,
          0.62 - i * 0.13,
          i * 0.22,
        );
      splashes.foam(x, z, 0.8 * wide, 2.6 * wide, 2.6, 0.75);
      for (let i = 0; i < 2 + power * 3; i++)
        mist.add({
          age: 0,
          life: 0.9,
          at: new Vector3(x + spread() * wide, 0.4, z + spread() * wide),
          speed: new Vector3(spread() * wide, 1.6 * wide, spread() * wide),
          size: 0.7 * wide,
          to: 2.6 * wide,
          alpha: 0.3,
        });
    },
  };
  const all = [foams, rings, drops, mist];
  all.forEach(({ mesh }, i) => {
    mesh.renderOrder = i + 1;
  });

  return {
    ...splashes,
    parts: all.map(({ mesh }) => mesh),
    /** A whale's breath: two jets that lean apart and break into mist. */
    blow: (x: number, y: number, z: number, heading: number, share: number, dt: number) => {
      const [asideX, asideZ] = [Math.sin(heading), Math.cos(heading)];
      for (let left = BREATH.drops * dt; left > random(); left--) {
        const lean = (random() < 0.5 ? 1 : -1) * (0.5 + random());
        splashes.drop(
          x,
          y,
          z,
          asideX * lean + spread() * 0.7,
          (9 + 3.5 * random()) * (1 - 0.45 * share),
          asideZ * lean + spread() * 0.7,
          0.05 + 0.07 * random(),
        );
      }
      for (let left = BREATH.mist * dt; left > random(); left--) {
        const lean = spread() * 2;
        mist.add({
          age: 0,
          life: 1.7,
          at: new Vector3(x, y + 0.4, z),
          speed: new Vector3(asideX * lean, (6.5 + 2 * random()) * (1 - 0.4 * share), asideZ * lean),
          size: 0.6,
          to: 3.4,
          alpha: 0.34,
        });
      }
    },
    /** Moves them on; true while any are out. */
    step: (dt: number, shown: number, camera: Quaternion) => {
      facing.copy(camera);
      // The drops first: some leave a ring.
      return [drops, foams, rings, mist].map(({ step }) => step(dt, shown)).some(Boolean);
    },
    clear: () => {
      for (const { clear } of all) clear();
    },
  };
}
