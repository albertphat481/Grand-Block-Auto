import * as THREE from 'three';

export class CutsceneDirector {
  constructor(scene) {
    this.scene = scene;
    this.queue = [];
    this.current = null;
    this.overlay = null;
    this.caption = null;
    this.createUi();
  }

  createUi() {
    this.overlay = document.createElement('div');
    this.overlay.className = 'cinematic-bars hidden';
    this.caption = document.createElement('div');
    this.caption.className = 'cinematic-caption';
    this.overlay.appendChild(this.caption);
    document.body.appendChild(this.overlay);
  }

  play(sequence, onComplete) {
    if (this.current) return false;
    this.queue = sequence.map((line) => ({ ...line }));
    this.onComplete = onComplete;
    this.playNext();
    return true;
  }

  playNext() {
    if (!this.queue.length) {
      this.current = null;
      this.overlay.classList.add('hidden');
      this.caption.textContent = '';
      this.onComplete?.();
      this.onComplete = null;
      return;
    }

    this.current = this.queue.shift();
    this.current.elapsed = 0;
    this.overlay.classList.remove('hidden');
    this.caption.textContent = '';
  }

  update(dt, camera, focusPosition) {
    if (!this.current) return false;

    this.current.elapsed += dt;
    const line = this.current;
    const targetText = line.text || '';
    const typedLength = Math.min(targetText.length, Math.floor(this.current.elapsed * 22));
    this.caption.textContent = `${line.speaker ? `${line.speaker}: ` : ''}${targetText.slice(0, typedLength)}`;

    if (line.lookAt) {
      const angle = line.angle ?? this.current.elapsed * 0.35;
      const distance = line.distance ?? 7;
      const height = line.height ?? 4;
      camera.position.set(
        focusPosition.x + Math.sin(angle) * distance,
        focusPosition.y + height,
        focusPosition.z + Math.cos(angle) * distance
      );
      camera.lookAt(focusPosition.x, focusPosition.y + 1.1, focusPosition.z);
    }

    if (this.current.elapsed >= (line.duration ?? 4.5)) {
      this.playNext();
    }
    return true;
  }
}
