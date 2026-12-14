import * as THREE from 'three';

export class MissionDirector {
  constructor(
    scene,
    camera,
    player,
    worldRoot,
    npcs,
    onWanted,
    onMoney,
    onHeal = null,
    onSave = null,
    storageKey = 'grand-block-auto-missions'
  ) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.worldRoot = worldRoot;
    this.npcs = npcs;
    this.onWanted = onWanted;
    this.onMoney = onMoney;
    this.onHeal = onHeal;
    this.onSave = onSave;
    this.storageKey = storageKey;

    this.active = false;
    this.phase = 'available';
    this.progress = 0;
    this.timer = 0;
    this.cutscene = null;
    this.cutsceneElapsed = 0;
    this.completedIds = new Set();
    this.safehouseDiscovered = false;
    this.enabled = true;

    this.givers = [];
    this.markers = [];
    this.targets = [];
    this.load();
    this.createUi();
  }

  createUi() {
    this.container = document.createElement('div');
    this.container.className = 'mission-story hidden';
    this.container.innerHTML = `
      <div class="mission-story-title"></div>
      <div class="mission-story-speaker"></div>
      <div class="mission-story-line"></div>
      <div class="mission-story-progress"></div>
    `;
    document.body.appendChild(this.container);
    this.titleEl = this.container.querySelector('.mission-story-title');
    this.speakerEl = this.container.querySelector('.mission-story-speaker');
    this.lineEl = this.container.querySelector('.mission-story-line');
    this.progressEl = this.container.querySelector('.mission-story-progress');

    this.prompt = document.createElement('div');
    this.prompt.className = 'mission-interaction hidden';
    document.body.appendChild(this.prompt);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    for (const marker of [...this.givers, ...this.markers, ...this.targets]) {
      marker.visible = this.enabled;
    }
    if (!this.enabled) {
      this.active = false;
      this.phase = 'available';
      this.pendingMission = null;
      this.cutscene = null;
      this.container?.classList.add('hidden');
      this.prompt?.classList.add('hidden');
      this.pendingInteraction = null;
      for (const target of this.targets) this.scene.remove(target);
      this.targets = [];
    }
  }

  load() {
    try {
      const data = JSON.parse(localStorage.getItem(this.storageKey) || '{}');
      this.completedIds = new Set(data.completedIds || []);
      this.safehouseDiscovered = !!data.safehouseDiscovered;
      this.moneyAtSave = Number(data.money || 0);
    } catch {
      this.completedIds = new Set();
    }
  }

  save(money = 0) {
    localStorage.setItem(this.storageKey, JSON.stringify({
      completedIds: [...this.completedIds],
      safehouseDiscovered: this.safehouseDiscovered,
      money,
    }));
  }

  addSafehouse(position, name) {
    this.safehouseDiscovered = true;
    const marker = this.createMarker(position, '#7fe2a7', 'SAFEHOUSE', 2.2);
    marker.userData.safehouseName = name;
    this.markers.push(marker);
  }

  addMissionGiver(position, mission) {
    const marker = this.createMarker(position, '#f2c14e', mission.giverName, 2.1);
    marker.userData.mission = mission;
    this.givers.push(marker);
  }

  createMarker(position, color, label, radius) {
    const group = new THREE.Group();
    group.position.copy(position);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.72, radius, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.75, radius * 0.75, 2.6, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    beacon.position.y = 1.3;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(8,10,14,.88)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 36px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 48);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthTest: true,
      depthWrite: false,
    }));
    sprite.scale.set(2.4, 0.45, 1);
    sprite.position.y = 2.6;

    group.add(ring, beacon, sprite);
    this.scene.add(group);
    return group;
  }

  makeCutscene(missionName, lines) {
    if (!lines || lines.length === 0) {
      this.cutscene = null;
      this.container.classList.add('hidden');
      return;
    }
    this.cutscene = {
      missionName,
      lines: lines.map((line) => ({ ...line })),
      index: 0,
      lineElapsed: 0,
    };
    this.container.classList.remove('hidden');
    this.titleEl.textContent = missionName;
  }

  updateCutscene(dt, focusPosition) {
    if (!this.cutscene) return false;
    const line = this.cutscene.lines[this.cutscene.index];
    this.cutscene.lineElapsed += dt;
    const typed = Math.min(line.text.length, Math.floor(this.cutscene.lineElapsed * 25));
    this.speakerEl.textContent = line.speaker || '';
    this.lineEl.textContent = line.text.slice(0, typed);
    this.progressEl.textContent = `${this.cutscene.index + 1}/${this.cutscene.lines.length}`;

    const angle = line.angle ?? this.cutscene.lineElapsed * 0.24;
    const distance = line.distance ?? 7;
    const height = line.height ?? 3.2;
    this.camera.position.set(
      focusPosition.x + Math.sin(angle) * distance,
      focusPosition.y + height,
      focusPosition.z + Math.cos(angle) * distance
    );
    this.camera.lookAt(focusPosition.x, focusPosition.y + 1.0, focusPosition.z);

    if (this.cutscene.lineElapsed >= (line.duration ?? 4.2)) {
      this.cutscene.index++;
      this.cutscene.lineElapsed = 0;
      if (this.cutscene.index >= this.cutscene.lines.length) {
        this.cutscene = null;
        this.container.classList.add('hidden');
        this.lineEl.textContent = '';
      }
    }
    return true;
  }

  startMission(mission) {
    if (this.active) return;
    this.active = true;
    this.phase = 'briefing';
    this.progress = 0;
    this.timer = mission.timeLimit ?? 0;

    this.makeCutscene(mission.title, mission.lines);
    this.pendingMission = mission;
  }

  update(dt, playerPosition, activeVehicle, money) {
    if (!this.enabled) return;
    this.lastMoney = money;
    const pulse = 1 + Math.sin(performance.now() * 0.004) * 0.035;
    for (let i = 0; i < this.givers.length; i++) this.givers[i].scale.set(pulse, 1, pulse);
    for (let i = 0; i < this.markers.length; i++) this.markers[i].scale.set(pulse, 1, pulse);
    for (let i = 0; i < this.targets.length; i++) this.targets[i].scale.set(pulse, 1, pulse);
    const focus = activeVehicle ? activeVehicle.body.position : playerPosition;
    if (this.updateCutscene(dt, focus)) return;

    if (this.active && this.phase === 'briefing' && !this.cutscene) {
      const mission = this.pendingMission;
      this.phase = mission.phases[0].type;
      this.progress = 0;
      this.timer = mission.phases[0].timeLimit ?? mission.timeLimit ?? 0;
      this.setTarget(mission.phases[0]);
    }

    if (this.active) {
      const mission = this.pendingMission;
      const phase = mission.phases[this.progress];
      if (!phase) return this.completeMission();

      if (phase.timeLimit) {
        this.timer -= dt;
        if (this.timer <= 0) return this.failMission('Hết thời gian');
      }

      const position = phase.position;
      if (position) {
        const dist = Math.hypot(focus.x - position.x, focus.z - position.z);
        if (dist < (phase.radius ?? 3.2)) {
          if (phase.type === 'drive' && !activeVehicle) return;
          this.progress++;
          const next = mission.phases[this.progress];
          if (next) {
            this.timer = next.timeLimit ?? mission.timeLimit ?? 0;
            this.setTarget(next);
            this.makeCutscene(mission.title, next.lines || []);
            this.phase = next.type;
          } else {
            this.completeMission();
          }
        }
      }
    }

    this.updateInteraction(playerPosition, activeVehicle);
  }

  setTarget(phase) {
    for (const target of this.targets) this.scene.remove(target);
    this.targets = [];
    if (!phase.position) return;
    const marker = this.createMarker(phase.position, phase.color || '#f2c14e', phase.label || 'OBJECTIVE', phase.radius ?? 2.4);
    marker.userData.objective = true;
    this.targets.push(marker);
  }

  updateInteraction(playerPosition, activeVehicle = null) {
    if (this.active || this.cutscene || activeVehicle) {
      this.prompt.classList.add('hidden');
      this.pendingInteraction = null;
      return;
    }

    let nearest = null;
    let nearestDist = Infinity;
    for (const marker of [...this.givers, ...this.markers]) {
      const dist = Math.hypot(playerPosition.x - marker.position.x, playerPosition.z - marker.position.z);
      if (dist < 4.2 && dist < nearestDist) {
        nearest = marker;
        nearestDist = dist;
      }
    }

    if (!nearest) {
      this.prompt.classList.add('hidden');
      this.pendingInteraction = null;
      return;
    }

    if (nearest.userData.mission) {
      this.prompt.textContent = 'Nhấn E — bắt đầu nhiệm vụ';
    } else {
      this.prompt.textContent = 'Nhấn E — mở Safehouse';
    }
    this.prompt.classList.remove('hidden');
    this.pendingInteraction = nearest;
  }

  interact(money) {
    if (this.pendingInteraction?.userData?.mission) {
      const mission = this.pendingInteraction.userData.mission;
      if (!this.completedIds.has(mission.id) || mission.repeatable) this.startMission(mission);
      return;
    }
    if (this.pendingInteraction) {
      this.save(money);
      this.onHeal?.();
      this.onSave?.();
      this.makeCutscene('SAFEHOUSE', [{
        speaker: 'Trò chơi',
        text: 'Trạng thái đã được lưu. Máu và giáp đã được hồi phục.',
        duration: 3.8,
      }]);
      this.player.body.velocity.set(0, 0, 0);
      this.player.body.position.y = this.pendingInteraction.position.y + 1.2;
    }
  }

  completeMission() {
    const mission = this.pendingMission;
    this.completedIds.add(mission.id);
    this.active = false;
    this.phase = 'available';
    this.pendingMission = null;
    for (const target of this.targets) this.scene.remove(target);
    this.targets = [];
    this.onMoney?.(mission.reward ?? 0);
    this.save((this.lastMoney ?? 0) + (mission.reward ?? 0));
    this.makeCutscene('MISSION PASSED', [
      { speaker: mission.giverName, text: mission.completeLine, duration: 4.2 },
      { speaker: 'Thưởng', text: `+$${mission.reward ?? 0}`, duration: 3.2 },
    ]);
  }

  failMission(reason) {
    this.active = false;
    this.phase = 'available';
    this.pendingMission = null;
    for (const target of this.targets) this.scene.remove(target);
    this.targets = [];
    this.makeCutscene('MISSION FAILED', [{ speaker: 'Thông báo', text: reason, duration: 3.5 }]);
  }

  remove() {
    for (const marker of [...this.givers, ...this.markers, ...this.targets]) this.scene.remove(marker);
  }
}
