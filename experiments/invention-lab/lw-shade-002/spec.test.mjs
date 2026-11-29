import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const spec = JSON.parse(await readFile(new URL('./spec.json', import.meta.url)));

const pinYZ = (theta, z, pivotY = spec.motion.pivot_y_mm, crank = spec.motion.crank_length_mm) => {
  const rad = theta * Math.PI / 180;
  return [pivotY + crank * Math.cos(rad), z - crank * Math.sin(rad)];
};

const slatZs = Array.from(
  { length: spec.motion.slat_count },
  (_, i) => spec.motion.first_slat_z_mm + i * spec.motion.pitch_mm,
);

test('independent 13-slat analytic oracle closes all 13 sampled poses with equal slat angles', () => {
  assert.equal(spec.motion.slat_count, 13);
  assert.equal(spec.motion.sample_angles_deg.length, 13);
  assert.equal(slatZs[0], 270);
  assert.equal(slatZs[12], 1230);
  for (const theta of spec.motion.sample_angles_deg) {
    const pins = slatZs.map((z) => pinYZ(theta, z));
    for (let i = 0; i < pins.length; i++) {
      const [py, pz] = pins[i];
      const crankLen = Math.hypot(py - spec.motion.pivot_y_mm, pz - slatZs[i]);
      assert.ok(Math.abs(crankLen - spec.motion.crank_length_mm) <= spec.oracles.loop_closure_mm);
      const deg = Math.atan2(-(pz - slatZs[i]), py - spec.motion.pivot_y_mm) * 180 / Math.PI;
      assert.ok(Math.abs(deg - theta) <= spec.oracles.angle_agreement_deg);
      if (i > 0) {
        const adj = Math.hypot(py - pins[i - 1][0], pz - pins[i - 1][1]);
        assert.ok(Math.abs(adj - spec.motion.pitch_mm) <= spec.oracles.loop_closure_mm);
      }
    }
    const fullSpan = Math.hypot(pins[12][0] - pins[0][0], pins[12][1] - pins[0][1]);
    assert.ok(Math.abs(fullSpan - spec.motion.coupler_span_mm) <= spec.oracles.loop_closure_mm);
  }
});

test('wrong coupler link length and mismatched slat angle fail the loop oracle', () => {
  const theta = 25;
  const c0 = pinYZ(theta, slatZs[0]);
  const c1WrongPitch = pinYZ(theta, slatZs[0] + spec.oracles.incorrect_link_length_mm);
  assert.ok(Math.abs(Math.hypot(c1WrongPitch[0] - c0[0], c1WrongPitch[1] - c0[1]) - spec.motion.pitch_mm) > spec.oracles.loop_closure_mm);
  const c6 = pinYZ(theta, slatZs[5]);
  const c7WrongAngle = pinYZ(theta + spec.oracles.wrong_slat_angle_offset_deg, slatZs[6]);
  assert.ok(Math.abs(Math.hypot(c7WrongAngle[0] - c6[0], c7WrongAngle[1] - c6[1]) - spec.motion.pitch_mm) > spec.oracles.loop_closure_mm);
});

test('reconciled side stack, 51 unique part IDs, manufacturer benchmarks, and honest gap claims', () => {
  const stack = spec.joint.axial_stack_x_mm;
  assert.equal(stack.slat_body[1] - stack.slat_body[0], 1076);
  assert.equal(stack.left_slat_gap[1] - stack.left_slat_gap[0], 2.0);
  assert.equal(stack.right_slat_gap[1] - stack.right_slat_gap[0], 2.0);
  assert.equal(stack.crank_to_coupler_gap[1] - stack.crank_to_coupler_gap[0], 0.5);
  assert.equal(stack.coupler_to_washer_gap[1] - stack.coupler_to_washer_gap[0], 0.5);
  assert.ok(stack.manual_handle[1] < stack.right_jamb_outer_edge);
  assert.deepEqual([spec.joint.washer.id_mm, spec.joint.washer.od_mm, spec.joint.washer.thickness_mm], [3.2, 7.0, 0.5]);
  assert.equal(spec.parts.length, 51);
  assert.equal(new Set(spec.parts.map((p) => p.id)).size, 51);
  for (const side of ['left', 'right']) {
    assert.equal(spec.parts.filter((part) => part.role === 'mount' && part.side === side).length,
      spec.mounting.screws_per_jamb);
  }
  assert.ok(spec.mounting.blind_bore_depth_mm > spec.mounting.nominal_engagement_mm);
  assert.ok(spec.manufacturer_sizing_benchmarks.length >= 3);
  assert.ok(spec.alternative_configs.length === 2);
  assert.ok(spec.invalid_configs.length >= 4);
  assert.ok(spec.slat.clear_vertical_gap_mm.deg_60 > 25, '60 deg must honestly acknowledge remaining vertical gap');
  assert.equal(spec.claims.physical_validation, false);
});
