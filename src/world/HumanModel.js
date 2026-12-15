import * as THREE from 'three';

const geoCache = new Map();
const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#eee8dc', roughness: 0.48 });
const irisMat = new THREE.MeshStandardMaterial({ color: '#34251c', roughness: 0.38 });

function cachedGeo(key, factory) {
  if (!geoCache.has(key)) {
    geoCache.set(key, factory());
  }
  return geoCache.get(key);
}

/**
 * Shared high-poly anatomical humanoid geometries using smooth LatheGeometry
 * profiles (18-22 radial segments) and CapsuleGeometry limbs.
 * Cached once globally so Player, all NPCs, and all Online Players share GPU buffers.
 */
export function getHumanoidGeometries() {
  return cachedGeo('humanoid_hipoly_v2', () => {
    // High-poly sculpted anatomical torso (hips -> waist -> ribcage -> broad pecs/shoulders)
    const torsoProfile = [
      new THREE.Vector2(0.01, -0.30),
      new THREE.Vector2(0.175, -0.295),
      new THREE.Vector2(0.182, -0.24),
      new THREE.Vector2(0.172, -0.17),
      new THREE.Vector2(0.186, -0.06),
      new THREE.Vector2(0.215, 0.06),
      new THREE.Vector2(0.242, 0.17),
      new THREE.Vector2(0.248, 0.24),
      new THREE.Vector2(0.21, 0.285),
      new THREE.Vector2(0.13, 0.305),
      new THREE.Vector2(0.08, 0.31),
    ];
    const torso = new THREE.LatheGeometry(torsoProfile, 36);

    // Open-front inner tee shirt insert
    const innerTee = new THREE.CylinderGeometry(0.106, 0.095, 0.50, 24);

    // Popped leather jacket collar + lapels
    const collar = new THREE.CylinderGeometry(
      0.155,
      0.178,
      0.115,
      28,
      1,
      true,
      Math.PI * 0.16,
      Math.PI * 1.68
    );

    // Sculpted waist belt + metallic buckle
    const belt = new THREE.CylinderGeometry(0.196, 0.196, 0.068, 32);
    const buckle = new THREE.BoxGeometry(0.075, 0.055, 0.042);

    // Neck & high-poly sculpted cranium + nose + ears + brow
    const neck = new THREE.CylinderGeometry(0.068, 0.084, 0.125, 24);
    const head = new THREE.SphereGeometry(0.148, 32, 24);
    const nose = new THREE.ConeGeometry(0.024, 0.052, 12);
    nose.rotateX(Math.PI / 2.2);
    const ear = new THREE.SphereGeometry(0.028, 12, 10);
    ear.scale(0.55, 1.25, 0.85);
    const hair = new THREE.SphereGeometry(
      0.157,
      32,
      20,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.58
    );
    const bangs = new THREE.CapsuleGeometry(0.032, 0.14, 8, 14);
    bangs.rotateZ(Math.PI / 2);
    const shadeLens = new THREE.CylinderGeometry(0.038, 0.036, 0.02, 16);
    shadeLens.rotateX(Math.PI / 2);
    const shadeBridge = new THREE.BoxGeometry(0.045, 0.012, 0.02);
    const eye = new THREE.SphereGeometry(0.027, 12, 8);
    const iris = new THREE.SphereGeometry(0.012, 10, 8);
    const eyelid = new THREE.SphereGeometry(0.031, 12, 8);

    // Hats (Fedora, Baseball Cap, LCPD Peaked Cap)
    const fedoraBrim = new THREE.CylinderGeometry(0.215, 0.215, 0.022, 32);
    const fedoraCrown = new THREE.CylinderGeometry(0.125, 0.145, 0.105, 28);
    const capDome = new THREE.SphereGeometry(
      0.158,
      28,
      18,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.52
    );
    const capVisor = new THREE.CylinderGeometry(0.15, 0.165, 0.018, 24, 1, false, -Math.PI * 0.35, Math.PI * 0.7);
    const copBadge = new THREE.CylinderGeometry(0.026, 0.026, 0.018, 16);
    copBadge.rotateX(Math.PI / 2);

    // Sculpted high-poly arm (deltoid -> bicep -> elbow -> forearm -> cuff -> hand + thumb)
    const shoulder = new THREE.SphereGeometry(0.094, 24, 18);
    const sleeveProfile = [
      new THREE.Vector2(0.052, -0.42),
      new THREE.Vector2(0.058, -0.35),
      new THREE.Vector2(0.068, -0.24),
      new THREE.Vector2(0.066, -0.18),
      new THREE.Vector2(0.082, -0.09),
      new THREE.Vector2(0.086, 0.0),
    ];
    const sleeve = new THREE.LatheGeometry(sleeveProfile, 24);
    const hand = new THREE.SphereGeometry(0.056, 18, 14);
    const thumb = new THREE.CapsuleGeometry(0.016, 0.032, 6, 10);

    // Sculpted high-poly leg (thigh -> knee -> calf -> ankle -> sole + boot upper)
    const legProfile = [
      new THREE.Vector2(0.070, -0.62),
      new THREE.Vector2(0.076, -0.54),
      new THREE.Vector2(0.088, -0.42),
      new THREE.Vector2(0.084, -0.31),
      new THREE.Vector2(0.104, -0.15),
      new THREE.Vector2(0.108, 0.0),
    ];
    const leg = new THREE.LatheGeometry(legProfile, 24);
    const pocket = new THREE.BoxGeometry(0.036, 0.13, 0.11);
    const boot = new THREE.CapsuleGeometry(0.066, 0.11, 10, 18);
    boot.rotateX(Math.PI / 2);
    const bootSole = new THREE.BoxGeometry(0.13, 0.032, 0.23);

    return {
      torso,
      innerTee,
      collar,
      belt,
      buckle,
      neck,
      head,
      nose,
      ear,
      hair,
      bangs,
      shadeLens,
      shadeBridge,
      eye,
      iris,
      eyelid,
      fedoraBrim,
      fedoraCrown,
      capDome,
      capVisor,
      copBadge,
      shoulder,
      sleeve,
      hand,
      thumb,
      leg,
      pocket,
      boot,
      bootSole,
    };
  });
}

/**
 * Builds a complete high-poly articulated humanoid character hierarchy.
 * @param {object} options
 */
export function buildHighPolyHumanoid({
  jacketColor = '#1b1f26',
  teeColor = '#2c313a',
  pantsColor = '#43513e',
  skinColor = '#d4a380',
  hairColor = '#1c1613',
  shoeColor = '#16181c',
  hat = null, // null | 'fedora' | 'cap' | 'cop'
  shades = false,
  hasJacketDetails = false,
  castShadow = true,
} = {}) {
  const g = getHumanoidGeometries();
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: jacketColor,
    roughness: hasJacketDetails ? 0.42 : 0.7,
    metalness: hasJacketDetails ? 0.18 : 0.08,
  });
  const teeMat = new THREE.MeshStandardMaterial({
    color: teeColor,
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsColor,
    roughness: 0.86,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.72,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: shoeColor,
    roughness: 0.65,
    metalness: 0.12,
  });

  // 1. Sculpted Torso
  const chest = new THREE.Mesh(g.torso, jacketMat);
  chest.scale.set(1.16, 1.0, 0.72);
  chest.position.y = 1.05;
  chest.castShadow = castShadow;
  root.add(chest);

  if (hasJacketDetails) {
    const innerTee = new THREE.Mesh(g.innerTee, teeMat);
    innerTee.scale.set(1.0, 1, 0.76);
    innerTee.position.set(0, 1.06, 0.115);
    root.add(innerTee);

    const collar = new THREE.Mesh(g.collar, jacketMat);
    collar.position.set(0, 1.36, -0.01);
    root.add(collar);

    const beltMat = new THREE.MeshStandardMaterial({
      color: '#141518',
      roughness: 0.5,
      metalness: 0.3,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: '#c2cad2',
      roughness: 0.25,
      metalness: 0.88,
    });
    const belt = new THREE.Mesh(g.belt, beltMat);
    belt.scale.set(1.16, 1, 0.73);
    belt.position.y = 0.77;
    const buckle = new THREE.Mesh(g.buckle, buckleMat);
    buckle.position.set(0, 0.77, 0.145);
    root.add(belt, buckle);
  }

  // 2. Neck & Sculpted Head
  const neck = new THREE.Mesh(g.neck, skinMat);
  neck.position.y = 1.38;
  root.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.54;

  const cranium = new THREE.Mesh(g.head, skinMat);
  cranium.scale.set(0.94, 1.12, 1.0);
  cranium.castShadow = castShadow;
  headGroup.add(cranium);

  // Simple separated eyes plus upper lids. The lids are animated as a tiny
  // scale/position change so it stays cheap for crowds and remote players.
  const eyeRoot = new THREE.Group();
  const eyelids = [];
  for (const side of [-1, 1]) {
    const eyeMesh = new THREE.Mesh(g.eye, eyeWhiteMat);
    eyeMesh.scale.set(1, 0.7, 0.48);
    eyeMesh.position.set(side * 0.052, 0.018, 0.139);
    const irisMesh = new THREE.Mesh(g.iris, irisMat);
    irisMesh.position.set(side * 0.052, 0.017, 0.151);
    const lid = new THREE.Mesh(g.eyelid, skinMat);
    lid.scale.set(1, 0.12, 0.5);
    lid.position.set(side * 0.052, 0.043, 0.141);
    eyeRoot.add(eyeMesh, irisMesh, lid);
    eyelids.push(lid);
  }
  headGroup.add(eyeRoot);

  const nose = new THREE.Mesh(g.nose, skinMat);
  nose.position.set(0, -0.005, 0.148);
  const earL = new THREE.Mesh(g.ear, skinMat);
  earL.position.set(0.136, 0.0, 0.0);
  const earR = new THREE.Mesh(g.ear, skinMat);
  earR.position.set(-0.136, 0.0, 0.0);
  headGroup.add(nose, earL, earR);

  const hairTop = new THREE.Mesh(g.hair, hairMat);
  hairTop.scale.set(0.97, 1.1, 1.04);
  hairTop.position.set(0, 0.02, -0.01);
  headGroup.add(hairTop);

  if (hasJacketDetails) {
    const bangs = new THREE.Mesh(g.bangs, hairMat);
    bangs.position.set(0, 0.115, 0.105);
    headGroup.add(bangs);
  }

  if (shades) {
    const lensL = new THREE.Mesh(g.shadeLens, shoeMat);
    lensL.position.set(0.05, 0.018, 0.138);
    const lensR = new THREE.Mesh(g.shadeLens, shoeMat);
    lensR.position.set(-0.05, 0.018, 0.138);
    const bridge = new THREE.Mesh(g.shadeBridge, shoeMat);
    bridge.position.set(0, 0.022, 0.145);
    headGroup.add(lensL, lensR, bridge);
  }

  if (hat === 'fedora' || hat === 'cop') {
    const hatMat = new THREE.MeshStandardMaterial({
      color: hat === 'cop' ? '#18263b' : '#1b1d22',
      roughness: 0.72,
    });
    const brim = new THREE.Mesh(g.fedoraBrim, hatMat);
    brim.position.set(0, 0.085, 0.02);
    const crown = new THREE.Mesh(g.fedoraCrown, hatMat);
    crown.position.set(0, 0.14, 0);
    headGroup.add(brim, crown);

    if (hat === 'cop') {
      const badgeMat = new THREE.MeshStandardMaterial({
        color: '#e6c24c',
        roughness: 0.25,
        metalness: 0.85,
      });
      const badge = new THREE.Mesh(g.copBadge, badgeMat);
      badge.position.set(0, 0.145, 0.135);
      headGroup.add(badge);
    }
  } else if (hat === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({
      color: jacketColor,
      roughness: 0.75,
    });
    const dome = new THREE.Mesh(g.capDome, capMat);
    dome.position.set(0, 0.04, 0);
    const visor = new THREE.Mesh(g.capVisor, capMat);
    visor.position.set(0, 0.055, 0.09);
    headGroup.add(dome, visor);
  }

  root.add(headGroup);

  const animation = { blinkTimer: 0, blinkDuration: 0.16, nextBlink: 2.2 + Math.random() * 3.8, blinkWeight: 0 };

  // 3. Articulated Arms (Deltoid Shoulder + Lathe Sleeve + Rounded Hand)
  const buildArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.30, 1.30, 0);

    const shoulder = new THREE.Mesh(g.shoulder, jacketMat);
    shoulder.castShadow = castShadow;
    pivot.add(shoulder);

    const sleeve = new THREE.Mesh(g.sleeve, jacketMat);
    sleeve.castShadow = castShadow;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(g.hand, skinMat);
    hand.scale.set(0.85, 1.15, 0.85);
    hand.position.y = -0.46;
    const thumb = new THREE.Mesh(g.thumb, skinMat);
    thumb.position.set(-side * 0.036, -0.445, 0.036);
    thumb.rotation.x = 0.55;
    pivot.add(hand, thumb);

    return pivot;
  };
  // Facing +Z: -X is character's RIGHT side, +X is character's LEFT side
  const rightArmPivot = buildArm(-1);
  const leftArmPivot = buildArm(1);
  root.add(leftArmPivot, rightArmPivot);

  // 4. Articulated Legs (Lathe Cargo/Trouser Leg + Cargo Pocket + Sculpted Boot)
  const buildLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.125, 0.74, 0);

    const legMesh = new THREE.Mesh(g.leg, pantsMat);
    legMesh.castShadow = castShadow;
    pivot.add(legMesh);

    if (hasJacketDetails) {
      const pocket = new THREE.Mesh(g.pocket, pantsMat);
      pocket.position.set(side * 0.09, -0.22, 0.01);
      pivot.add(pocket);
    }

    const boot = new THREE.Mesh(g.boot, shoeMat);
    boot.scale.set(1.05, 0.82, 1.05);
    boot.position.set(0, -0.66, 0.04);
    const sole = new THREE.Mesh(g.bootSole, shoeMat);
    sole.position.set(0, -0.71, 0.045);
    pivot.add(boot, sole);

    return pivot;
  };
  const rightLegPivot = buildLeg(-1);
  const leftLegPivot = buildLeg(1);
  root.add(leftLegPivot, rightLegPivot);

  return {
    root,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    shirtMat: jacketMat,
    pantsMat,
    skinMat,
    headGroup,
    eyeRoot,
    eyelids,
    animation,
  };
}

/** Advance low-cost facial animation with a clamped frame delta. */
export function updateHumanoidAnimation(human, deltaTime) {
  if (!human?.eyelids?.length || !human.animation) return;
  const dt = THREE.MathUtils.clamp(Number(deltaTime) || 0, 0, 0.05);
  const state = human.animation;
  state.nextBlink -= dt;
  if (state.nextBlink <= 0 && state.blinkTimer <= 0) {
    state.blinkDuration = Math.random() < 0.12 ? 0.24 : 0.16;
    state.blinkTimer = state.blinkDuration;
    state.nextBlink = 2.2 + Math.random() * 4.8;
  }
  if (state.blinkTimer > 0) {
    state.blinkTimer = Math.max(0, state.blinkTimer - dt);
    const phase = 1 - state.blinkTimer / state.blinkDuration;
    state.blinkWeight = THREE.MathUtils.clamp(1 - Math.abs(phase - 0.5) * 2, 0, 1);
  } else {
    state.blinkWeight = 0;
  }
  const close = state.blinkWeight;
  for (const lid of human.eyelids) {
    lid.scale.y = 0.12 + close * 1.65;
    lid.position.y = 0.043 - close * 0.017;
  }
}
