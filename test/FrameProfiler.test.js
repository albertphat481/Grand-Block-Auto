import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameProfiler } from '../src/ui/FrameProfiler.js';

test('accumulates per-section averages over marked frames', () => {
  const prof = new FrameProfiler(true);
  prof.mark('step', 2);
  prof.mark('render', 6);
  prof.mark('step', 4);
  prof.mark('render', 2);

  const snap = prof.snapshot();
  assert.equal(snap.step, 3);
  assert.equal(snap.render, 4);
});

test('disabled profiler ignores marks', () => {
  const prof = new FrameProfiler(false);
  prof.mark('step', 10);
  assert.deepEqual(prof.snapshot(), {});
});

test('reset clears accumulated marks', () => {
  const prof = new FrameProfiler(true);
  prof.mark('step', 10);
  prof.reset();
  assert.deepEqual(prof.snapshot(), {});
  prof.mark('step', 1);
  assert.equal(prof.snapshot().step, 1);
});
