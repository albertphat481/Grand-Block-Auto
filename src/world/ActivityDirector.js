import * as THREE from 'three';

const RACE_LAPS = 2;
const RACE_CHECKPOINTS = 5;
const DRIFT_SECONDS = 45;

export class ActivityDirector {
  constructor(scene, { onUpdate = null, onComplete = null } = {}) {
    this.scene = scene;
    this.onUpdate = onUpdate;
    this.onComplete = onComplete;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.active = false;
    this.mode = null;
    this.nextMode = 'race';
    this.phase = 'idle';
    this.elapsed = 0;
    this.countdown = 0;
    this.score = 0;
    this.lap = 1;
    this.checkpoint = 0;
    this.gates = [];
    this._lastUiSecond = -1;
  }

  startNext(car) {
    const mode = this.nextMode;
    this.nextMode = mode === 'race' ? 'drift' : 'race';
    return this.start(mode, car);
  }

  start(mode, car) {
    if (this.active) return false;
    if (!car || car.exploded) {
      this.onUpdate?.({ visible: true, title: 'CẦN CÓ XE', status: 'Hãy lên xe trước khi bắt đầu thử thách.', ranking: '', startLabel: 'ĐÓNG' });
      return false;
    }
    this.clearGates();
    this.active = true;
    this.mode = mode === 'drift' ? 'drift' : 'race';
    this.phase = 'countdown';
    this.countdown = 3.5;
    this.elapsed = 0;
    this.score = 0;
    this.lap = 1;
    this.checkpoint = 0;
    this._lastUiSecond = -1;
    if (this.mode === 'race') this.createRaceGates(car);
    this.emit(this.mode === 'race' ? 'ĐUA CHECKPOINT' : 'THỬ THÁCH DRIFT', '3', 'HẠNG 1/1 • BẠN');
    return true;
  }

  createRaceGates(car) {
    const yaw = 2 * Math.atan2(car.body.quaternion.y, car.body.quaternion.w);
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const origin = new THREE.Vector3(car.body.position.x, 0, car.body.position.z);
    const offsets = [
      forward.clone().multiplyScalar(34),
      forward.clone().multiplyScalar(62).addScaledVector(right, 28),
      forward.clone().multiplyScalar(20).addScaledVector(right, 58),
      forward.clone().multiplyScalar(-32).addScaledVector(right, 44),
      forward.clone().multiplyScalar(-44).addScaledVector(right, -4),
    ];
    const colors = [0xffcc55, 0x55d7ae, 0x61b8ff, 0xff7b6e, 0xd08cff];
    this.gates = offsets.slice(0, RACE_CHECKPOINTS).map((offset, index) => {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(3.6, 0.16, 8, 36),
        new THREE.MeshBasicMaterial({ color: colors[index], transparent: true, opacity: 0.82 })
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.copy(origin).add(offset);
      mesh.position.y = 0.28;
      mesh.userData.baseY = mesh.position.y;
      this.group.add(mesh);
      return { position: mesh.position.clone(), mesh };
    });
    this.updateGateVisibility();
  }

  updateGateVisibility() {
    for (let i = 0; i < this.gates.length; i++) {
      const active = i === this.checkpoint;
      this.gates[i].mesh.visible = active;
      this.gates[i].mesh.material.opacity = active ? 0.95 : 0.25;
    }
  }

  update(dt, car) {
    if (!this.active) return;
    dt = THREE.MathUtils.clamp(Number(dt) || 0, 0, 0.05);
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const left = Math.max(0, Math.ceil(this.countdown));
      this.emit(this.mode === 'race' ? 'ĐUA CHECKPOINT' : 'THỬ THÁCH DRIFT', left ? String(left) : 'XUẤT PHÁT!', 'HẠNG 1/1 • BẠN');
      if (this.countdown <= 0) this.phase = 'running';
      return;
    }
    if (this.phase !== 'running') return;
    this.elapsed += dt;
    const second = Math.floor(this.elapsed);

    if (this.mode === 'race') {
      if (!car || car.exploded) return this.finish(false);
      const gate = this.gates[this.checkpoint];
      if (gate && Math.hypot(car.body.position.x - gate.position.x, car.body.position.z - gate.position.z) < 4.2) {
        this.checkpoint++;
        if (this.checkpoint >= this.gates.length) {
          this.checkpoint = 0;
          this.lap++;
          if (this.lap > RACE_LAPS) return this.finish(true);
        }
        this.updateGateVisibility();
      }
      if (second !== this._lastUiSecond) {
        this._lastUiSecond = second;
        this.emit('ĐUA CHECKPOINT', `VÒNG ${this.lap}/${RACE_LAPS} • CP ${this.checkpoint + 1}/${this.gates.length} • ${this.formatTime(this.elapsed)}`, 'HẠNG 1/1 • BẠN');
      }
      for (const gateMesh of this.group.children) gateMesh.position.y = gateMesh.userData.baseY + Math.sin(this.elapsed * 2.4) * 0.12;
    } else {
      if (!car || car.exploded || this.elapsed >= DRIFT_SECONDS) return this.finish(true);
      const drift = Math.abs(car.smoothedSteer || 0);
      const speedFactor = THREE.MathUtils.clamp((Math.abs(car.speed || 0) - 5) / 16, 0, 1);
      if (drift > 0.22 && speedFactor > 0) this.score += Math.round(drift * speedFactor * 110 * dt);
      if (second !== this._lastUiSecond) {
        this._lastUiSecond = second;
        this.emit('THỬ THÁCH DRIFT', `${this.formatTime(Math.max(0, DRIFT_SECONDS - this.elapsed))} CÒN LẠI`, `ĐIỂM ${this.score.toLocaleString()} • MỤC TIÊU 1.000`);
      }
    }
  }

  finish(success) {
    const reward = success ? (this.mode === 'race' ? 1200 : Math.max(100, Math.floor(this.score / 2))) : 0;
    this.active = false;
    this.phase = 'finished';
    this.clearGates();
    const title = success ? 'THỬ THÁCH HOÀN THÀNH' : 'THỬ THÁCH KẾT THÚC';
    const status = this.mode === 'race' ? `${this.formatTime(this.elapsed)} • ${RACE_LAPS} VÒNG` : `${this.score.toLocaleString()} ĐIỂM`;
    this.emit(title, status, success ? `HẠNG 1/1 • +$${reward}` : 'KHÔNG CÓ THƯỞNG');
    this.onComplete?.({ success, reward, score: this.score, mode: this.mode });
  }

  emit(title, status, ranking) {
    this.onUpdate?.({
      visible: true, title, status, ranking, mode: this.mode, phase: this.phase,
      elapsed: this.elapsed, lap: this.lap, checkpoint: this.checkpoint, score: this.score,
      startLabel: 'ĐÓNG',
    });
  }

  getNetworkState() {
    return this.active ? {
      mode: this.mode, phase: this.phase, elapsed: Math.round(this.elapsed * 10) / 10,
      lap: this.lap, checkpoint: this.checkpoint, score: this.score,
    } : null;
  }

  close() {
    this.active = false;
    this.phase = 'idle';
    this.clearGates();
    this.onUpdate?.({ visible: false });
  }

  clearGates() {
    for (const gate of this.gates) {
      this.group.remove(gate.mesh);
      gate.mesh.geometry.dispose();
      gate.mesh.material.dispose();
    }
    this.gates.length = 0;
  }

  formatTime(seconds) {
    const total = Math.max(0, Math.floor(seconds * 100));
    return `${Math.floor(total / 6000)}:${String(Math.floor(total / 100) % 60).padStart(2, '0')}.${String(total % 100).padStart(2, '0')}`;
  }
}
