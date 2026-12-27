import * as THREE from 'three';
import type { CourtTextureSet } from './textures';

// Regulation BWF badminton court dimensions (1 unit = 1m)
export const COURT_LENGTH = 13.4; // Z axis
export const COURT_WIDTH = 6.1; // X axis
export const SINGLES_WIDTH = 5.18;
export const LINE_WIDTH = 0.05; // slightly emphasized for crisp readability at broadcast angles
export const SHORT_SERVICE_DIST = 1.98;
export const LONG_SERVICE_DOUBLES_INSET = 0.76;
export const NET_HEIGHT_POST = 1.55;
export const NET_HEIGHT_CENTER = 1.524;

function addLineBox(
  parent: THREE.Group,
  geomCache: THREE.BufferGeometry[],
  material: THREE.Material,
  w: number,
  d: number,
  x: number,
  z: number,
  y = 0.012,
): void {
  const geo = new THREE.PlaneGeometry(w, d);
  geomCache.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

export function createBadmintonCourt(textures: CourtTextureSet): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // Surrounding indoor arena floor (far below mat with >= 0.03 offset to prevent z-fighting)
  const floorGeo = new THREE.PlaneGeometry(58, 58);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.apronAlbedo,
    roughness: 0.88,
    metalness: 0.04,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.05;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  geometries.push(floorGeo);
  materials.push(floorMat);

  // Outer deep-emerald border apron of the tournament PVC mat
  const outerMatGeo = new THREE.BoxGeometry(10.6, 0.045, 18.2);
  const outerMatMat = new THREE.MeshStandardMaterial({
    color: 0x0b5235,
    bumpMap: textures.matBump,
    bumpScale: 0.008,
    roughness: 0.78,
    metalness: 0.02,
  });
  const outerMat = new THREE.Mesh(outerMatGeo, outerMatMat);
  outerMat.position.y = -0.026;
  outerMat.receiveShadow = true;
  group.add(outerMat);
  geometries.push(outerMatGeo);
  materials.push(outerMatMat);

  // Beveled edge trim strip framing the green mat
  const trimGeo = new THREE.BoxGeometry(10.72, 0.018, 18.32);
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x162620,
    roughness: 0.55,
    metalness: 0.25,
  });
  const trim = new THREE.Mesh(trimGeo, trimMat);
  trim.position.y = -0.041;
  group.add(trim);
  geometries.push(trimGeo);
  materials.push(trimMat);

  // Primary bright BWF emerald-green playing surface
  const playGeo = new THREE.PlaneGeometry(COURT_WIDTH + 0.52, COURT_LENGTH + 0.62);
  const playMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.matAlbedo,
    bumpMap: textures.matBump,
    bumpScale: 0.012,
    roughnessMap: textures.matRoughness,
    roughness: 0.85,
    metalness: 0.02,
  });
  const playSurface = new THREE.Mesh(playGeo, playMat);
  playSurface.rotation.x = -Math.PI / 2;
  playSurface.position.y = 0.002;
  playSurface.receiveShadow = true;
  group.add(playSurface);
  geometries.push(playGeo);
  materials.push(playMat);

  // Crisp chalk-white court lines with polygonOffset to avoid z-fighting
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7f4,
    roughness: 0.62,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(lineMat);

  const halfL = COURT_LENGTH / 2;
  const halfW = COURT_WIDTH / 2;
  const halfSinglesW = SINGLES_WIDTH / 2;

  // Back baselines
  addLineBox(group, geometries, lineMat, COURT_WIDTH + LINE_WIDTH, LINE_WIDTH, 0, -halfL);
  addLineBox(group, geometries, lineMat, COURT_WIDTH + LINE_WIDTH, LINE_WIDTH, 0, halfL);

  // Outer doubles sidelines
  addLineBox(group, geometries, lineMat, LINE_WIDTH, COURT_LENGTH, -halfW, 0);
  addLineBox(group, geometries, lineMat, LINE_WIDTH, COURT_LENGTH, halfW, 0);

  // Inner singles sidelines
  addLineBox(group, geometries, lineMat, LINE_WIDTH, COURT_LENGTH, -halfSinglesW, 0);
  addLineBox(group, geometries, lineMat, LINE_WIDTH, COURT_LENGTH, halfSinglesW, 0);

  // Short service lines
  addLineBox(group, geometries, lineMat, COURT_WIDTH, LINE_WIDTH, 0, -SHORT_SERVICE_DIST);
  addLineBox(group, geometries, lineMat, COURT_WIDTH, LINE_WIDTH, 0, SHORT_SERVICE_DIST);

  // Doubles long service lines
  const longZ = halfL - LONG_SERVICE_DOUBLES_INSET;
  addLineBox(group, geometries, lineMat, COURT_WIDTH, LINE_WIDTH, 0, -longZ);
  addLineBox(group, geometries, lineMat, COURT_WIDTH, LINE_WIDTH, 0, longZ);

  // Center lines splitting service courts
  const centerSegLen = halfL - SHORT_SERVICE_DIST;
  const centerSegZ = SHORT_SERVICE_DIST + centerSegLen / 2;
  addLineBox(group, geometries, lineMat, LINE_WIDTH, centerSegLen, 0, -centerSegZ);
  addLineBox(group, geometries, lineMat, LINE_WIDTH, centerSegLen, 0, centerSegZ);

  // Subtle net center court line marker
  addLineBox(group, geometries, lineMat, COURT_WIDTH + 0.3, 0.035, 0, 0, 0.008);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createNetAssembly(textures: CourtTextureSet): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x222e29,
    roughness: 0.32,
    metalness: 0.82,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca83d,
    roughness: 0.25,
    metalness: 0.88,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x16221d,
    roughness: 0.72,
    metalness: 0.35,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x0e1412,
    roughness: 0.92,
    metalness: 0.05,
  });
  const tapeMat = new THREE.MeshStandardMaterial({
    color: 0xf5f8f5,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const meshMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.netMesh,
    transparent: true,
    alphaTest: 0.12,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  materials.push(postMat, brassMat, baseMat, rubberMat, tapeMat, meshMat, shadowMat);

  const postX = COURT_WIDTH / 2 + 0.06;
  const sledGeo = new THREE.BoxGeometry(0.46, 0.09, 0.62);
  const footGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.03, 12);
  const wheelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.035, 16);
  const postGeo = new THREE.CylinderGeometry(0.026, 0.032, NET_HEIGHT_POST, 18);
  const collarGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.065, 16);
  const finialGeo = new THREE.SphereGeometry(0.034, 16, 12);
  const braceGeo = new THREE.BoxGeometry(0.04, 0.36, 0.04);
  const shadowGeo = new THREE.CircleGeometry(0.55, 24);
  geometries.push(sledGeo, footGeo, wheelGeo, postGeo, collarGeo, finialGeo, braceGeo, shadowGeo);

  [-1, 1].forEach((side) => {
    const unit = new THREE.Group();
    unit.position.set(side * postX, 0, 0);

    // Weighted steel base sled sitting flush on rubber feet
    const sled = new THREE.Mesh(sledGeo, baseMat);
    sled.position.set(side * 0.22, 0.065, 0);
    sled.castShadow = true;
    sled.receiveShadow = true;
    unit.add(sled);

    // 4 rubber leveling feet
    [
      [-0.17, -0.24],
      [0.17, -0.24],
      [-0.17, 0.24],
      [0.17, 0.24],
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, rubberMat);
      foot.position.set(side * 0.22 + fx, 0.015, fz);
      unit.add(foot);
    });

    // Rear transport caster wheels
    [-0.22, 0.22].forEach((wz) => {
      const wheel = new THREE.Mesh(wheelGeo, rubberMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(side * 0.45, 0.045, wz);
      unit.add(wheel);
    });

    // Gusset diagonal brace
    const brace = new THREE.Mesh(braceGeo, postMat);
    brace.position.set(side * 0.12, 0.22, 0);
    brace.rotation.z = side * 0.56;
    brace.castShadow = true;
    unit.add(brace);

    // Vertical post anchored at sled front edge on court sideline
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(0, NET_HEIGHT_POST / 2, 0);
    post.castShadow = true;
    post.receiveShadow = true;
    unit.add(post);

    // Brass tension collars (lower ratchet + top pulley mount)
    const lowerCollar = new THREE.Mesh(collarGeo, brassMat);
    lowerCollar.position.set(0, 0.78, 0);
    unit.add(lowerCollar);

    const topCollar = new THREE.Mesh(collarGeo, brassMat);
    topCollar.position.set(0, NET_HEIGHT_POST - 0.04, 0);
    unit.add(topCollar);

    const finial = new THREE.Mesh(finialGeo, brassMat);
    finial.position.set(0, NET_HEIGHT_POST + 0.018, 0);
    unit.add(finial);

    // Contact shadow disc grounded under sled
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(side * 0.18, 0.006, 0);
    shadow.scale.set(1.05, 1.25, 1);
    unit.add(shadow);

    group.add(unit);
  });

  // Net mesh with subtle realistic catenary sag from 1.55m posts to 1.524m center
  const netWidth = postX * 2;
  const netDepth = 0.76;
  const netGeo = new THREE.PlaneGeometry(netWidth, netDepth, 24, 2);
  const posAttr = netGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i += 1) {
    const x = posAttr.getX(i);
    const norm = Math.abs(x) / (netWidth / 2);
    const sag = (NET_HEIGHT_POST - NET_HEIGHT_CENTER) * (1 - norm * norm);
    posAttr.setY(i, posAttr.getY(i) - sag);
  }
  netGeo.computeVertexNormals();
  const net = new THREE.Mesh(netGeo, meshMat);
  net.position.set(0, NET_HEIGHT_POST - netDepth / 2, 0);
  net.castShadow = true;
  group.add(net);
  geometries.push(netGeo);

  // White vinyl top headband tape following catenary sag
  const topTapeGeo = new THREE.PlaneGeometry(netWidth, 0.075, 24, 1);
  const tapeAttr = topTapeGeo.attributes.position;
  for (let i = 0; i < tapeAttr.count; i += 1) {
    const x = tapeAttr.getX(i);
    const norm = Math.abs(x) / (netWidth / 2);
    const sag = (NET_HEIGHT_POST - NET_HEIGHT_CENTER) * (1 - norm * norm);
    tapeAttr.setY(i, tapeAttr.getY(i) - sag);
  }
  topTapeGeo.computeVertexNormals();
  const topTape = new THREE.Mesh(topTapeGeo, tapeMat);
  topTape.position.set(0, NET_HEIGHT_POST - 0.036, 0);
  topTape.castShadow = true;
  group.add(topTape);
  geometries.push(topTapeGeo);

  // Side vertical binding tapes
  const sideTapeGeo = new THREE.BoxGeometry(0.048, netDepth, 0.018);
  geometries.push(sideTapeGeo);
  [-1, 1].forEach((side) => {
    const st = new THREE.Mesh(sideTapeGeo, tapeMat);
    st.position.set(side * (netWidth / 2 - 0.025), NET_HEIGHT_POST - netDepth / 2, 0);
    group.add(st);
  });

  // Bottom nylon tension cord
  const cordGeo = new THREE.CylinderGeometry(0.008, 0.008, netWidth, 8);
  cordGeo.rotateZ(Math.PI / 2);
  const cord = new THREE.Mesh(cordGeo, tapeMat);
  cord.position.set(0, NET_HEIGHT_POST - netDepth - 0.02, 0);
  group.add(cord);
  geometries.push(cordGeo);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createShuttlecock(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const corkMat = new THREE.MeshStandardMaterial({
    color: 0xf4eee0,
    roughness: 0.72,
    metalness: 0.0,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x0f7a4c,
    roughness: 0.42,
    metalness: 0.08,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe6ad3a,
    roughness: 0.3,
    metalness: 0.65,
  });
  const featherMat = new THREE.MeshStandardMaterial({
    color: 0xfbfaf5,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  materials.push(corkMat, bandMat, goldTrimMat, featherMat);

  // Rounded cork base dome via LatheGeometry pivoted at bottom center
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.022, 0.006),
    new THREE.Vector2(0.042, 0.022),
    new THREE.Vector2(0.048, 0.048),
    new THREE.Vector2(0.045, 0.072),
    new THREE.Vector2(0.0, 0.072),
  ];
  const corkGeo = new THREE.LatheGeometry(profile, 20);
  const cork = new THREE.Mesh(corkGeo, corkMat);
  cork.castShadow = true;
  group.add(cork);
  geometries.push(corkGeo);

  // Green tournament collar band + gold pinstripe
  const bandGeo = new THREE.CylinderGeometry(0.0465, 0.048, 0.018, 20);
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = 0.062;
  group.add(band);
  geometries.push(bandGeo);

  const ringGeo = new THREE.TorusGeometry(0.056, 0.003, 8, 24);
  ringGeo.rotateX(Math.PI / 2);
  const upperRing = new THREE.Mesh(ringGeo, goldTrimMat);
  upperRing.position.y = 0.115;
  group.add(upperRing);
  geometries.push(ringGeo);

  // Flared skirt of 16 feather vanes in an InstancedMesh
  const vaneCount = 16;
  const vaneGeo = new THREE.PlaneGeometry(0.024, 0.165);
  const vaneMesh = new THREE.InstancedMesh(vaneGeo, featherMat, vaneCount);
  vaneMesh.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < vaneCount; i += 1) {
    const angle = (i / vaneCount) * Math.PI * 2;
    const radius = 0.068;
    dummy.position.set(Math.cos(angle) * radius, 0.145, Math.sin(angle) * radius);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.rotateX(-0.32);
    dummy.updateMatrix();
    vaneMesh.setMatrixAt(i, dummy.matrix);
  }
  vaneMesh.instanceMatrix.needsUpdate = true;
  vaneMesh.computeBoundingSphere();
  group.add(vaneMesh);
  geometries.push(vaneGeo);

  // Slightly scale up for clear visual storytelling on the court mat
  group.scale.setScalar(2.4);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createBadmintonRacket(
  textures: CourtTextureSet,
  frameColor = 0xe6ad3a,
): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x1a201d,
    roughness: 0.88,
    metalness: 0.02,
  });
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0x1c2824,
    roughness: 0.24,
    metalness: 0.72,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: frameColor,
    roughness: 0.28,
    metalness: 0.65,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x12784b,
    roughness: 0.42,
    metalness: 0.15,
  });
  const stringMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stringBed,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  materials.push(gripMat, shaftMat, frameMat, capMat, stringMat);

  // Octagonal PU grip handle (pivot at butt cap y = 0)
  const handleGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.38, 8);
  const handle = new THREE.Mesh(handleGeo, gripMat);
  handle.position.y = 0.2;
  handle.castShadow = true;
  group.add(handle);
  geometries.push(handleGeo);

  // Butt cap
  const buttGeo = new THREE.CylinderGeometry(0.031, 0.033, 0.032, 8);
  const butt = new THREE.Mesh(buttGeo, capMat);
  butt.position.y = 0.016;
  group.add(butt);
  geometries.push(buttGeo);

  // Tapered cone ferrule
  const coneGeo = new THREE.CylinderGeometry(0.011, 0.026, 0.095, 16);
  const cone = new THREE.Mesh(coneGeo, capMat);
  cone.position.y = 0.435;
  group.add(cone);
  geometries.push(coneGeo);

  // Carbon shaft
  const shaftGeo = new THREE.CylinderGeometry(0.0085, 0.0095, 0.49, 12);
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.position.y = 0.72;
  shaft.castShadow = true;
  group.add(shaft);
  geometries.push(shaftGeo);

  // T-joint collar
  const tJointGeo = new THREE.BoxGeometry(0.056, 0.036, 0.028);
  const tJoint = new THREE.Mesh(tJointGeo, frameMat);
  tJoint.position.y = 0.975;
  group.add(tJoint);
  geometries.push(tJointGeo);

  // Isometric oval head frame
  const headGeo = new THREE.TorusGeometry(0.19, 0.015, 12, 36);
  const head = new THREE.Mesh(headGeo, frameMat);
  head.scale.set(0.92, 1.24, 0.85);
  head.position.y = 1.21;
  head.castShadow = true;
  group.add(head);
  geometries.push(headGeo);

  // Woven string bed
  const stringGeo = new THREE.CircleGeometry(0.185, 28);
  const strings = new THREE.Mesh(stringGeo, stringMat);
  strings.scale.set(0.9, 1.21, 1);
  strings.position.y = 1.21;
  group.add(strings);
  geometries.push(stringGeo);

  // Scale slightly for crisp arena readability
  group.scale.setScalar(1.38);

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createArenaSurround(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const boardMat = new THREE.MeshStandardMaterial({
    color: 0x0b2a1e,
    roughness: 0.75,
    metalness: 0.12,
  });
  const boardEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x1a7e53,
    roughness: 0.55,
    metalness: 0.1,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x151e1b,
    roughness: 0.45,
    metalness: 0.78,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xf7fbf6,
    emissive: 0xeef8f0,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  materials.push(boardMat, boardEdgeMat, trussMat, ledMat);

  // Low padded perimeter A-boards encircling the green court apron with closed corners
  const sideBoardGeo = new THREE.BoxGeometry(0.24, 0.72, 21.44);
  const endBoardGeo = new THREE.BoxGeometry(13.84, 0.72, 0.24);
  const sideAccentGeo = new THREE.BoxGeometry(0.26, 0.08, 21.44);
  const endAccentGeo = new THREE.BoxGeometry(13.84, 0.08, 0.26);
  geometries.push(sideBoardGeo, endBoardGeo, sideAccentGeo, endAccentGeo);

  [-6.8, 6.8].forEach((x) => {
    const board = new THREE.Mesh(sideBoardGeo, boardMat);
    board.position.set(x, 0.31, 0);
    board.receiveShadow = true;
    group.add(board);

    const accent = new THREE.Mesh(sideAccentGeo, boardEdgeMat);
    accent.position.set(x, 0.65, 0);
    group.add(accent);
  });

  [-10.6, 10.6].forEach((z) => {
    const board = new THREE.Mesh(endBoardGeo, boardMat);
    board.position.set(0, 0.31, z);
    board.receiveShadow = true;
    group.add(board);

    const accent = new THREE.Mesh(endAccentGeo, boardEdgeMat);
    accent.position.set(0, 0.65, z);
    group.add(accent);
  });

  // Overhead stadium LED lighting rig framing the court ceiling above
  const beamGeo = new THREE.BoxGeometry(10.8, 0.24, 0.24);
  const lightBarGeo = new THREE.BoxGeometry(3.8, 0.08, 0.28);
  geometries.push(beamGeo, lightBarGeo);

  [-5.2, 5.2].forEach((z) => {
    const beam = new THREE.Mesh(beamGeo, trussMat);
    beam.position.set(0, 7.6, z);
    group.add(beam);

    [-3.1, 3.1].forEach((x) => {
      const strip = new THREE.Mesh(lightBarGeo, ledMat);
      strip.position.set(x, 7.45, z);
      group.add(strip);
    });
  });

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
