import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Box3, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const demand = (value, message) => { if (!value) throw new Error(message); };
const json = async (dir, file) => JSON.parse(await readFile(join(dir, file), 'utf8'));
export const digest = async (dir, file) => createHash('sha256').update(await readFile(join(dir, file))).digest('hex');
const slice = (buffer) => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);

function close(actual, expected, tolerance, label) {
  demand(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} differs from ${expected} (tol ${tolerance})`);
}

function expectedBoundsMm(part, cad, spec) {
  const source = cad.parts[part.id].cad.bounds_mm;
  const low = source[0];
  const high = source[1];
  const py = (part.role === 'rotor' || part.role === 'washer' || part.role === 'coupler' || part.role === 'handle')
    ? spec.motion.pivot_y_mm : 0;
  const dz = (part.role === 'rotor' || part.role === 'washer') ? (part.axis_z_mm ?? 0) : 0;
  // CAD [X, Y, Z] -> glTF [X, Z, -Y]
  return [
    [low[0], low[2] + dz, -(high[1] + py)],
    [high[0], high[2] + dz, -(low[1] + py)],
  ];
}

function cadMatrixToGlbMatrix(mCad) {
  // M_glb = S * M_cad * S^-1 where S maps [x, y, z] -> [x, z, -y] (in meters for translation)
  // Row-major mCad (4x4 in mm) -> Three.js Matrix4
  const R = [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ];
  const Rt = [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ];
  const rotCad = [
    [mCad[0][0], mCad[0][1], mCad[0][2]],
    [mCad[1][0], mCad[1][1], mCad[1][2]],
    [mCad[2][0], mCad[2][1], mCad[2][2]],
  ];
  const tmp = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 3 }, (_, j) =>
      rotCad[i][0] * Rt[0][j] + rotCad[i][1] * Rt[1][j] + rotCad[i][2] * Rt[2][j],
    ),
  );
  const rotGlb = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 3 }, (_, j) =>
      R[i][0] * tmp[0][j] + R[i][1] * tmp[1][j] + R[i][2] * tmp[2][j],
    ),
  );
  const tGlb = [
    mCad[0][3] / 1000,
    mCad[2][3] / 1000,
    -mCad[1][3] / 1000,
  ];
  const out = new Matrix4();
  out.set(
    rotGlb[0][0], rotGlb[0][1], rotGlb[0][2], tGlb[0],
    rotGlb[1][0], rotGlb[1][1], rotGlb[1][2], tGlb[1],
    rotGlb[2][0], rotGlb[2][1], rotGlb[2][2], tGlb[2],
    0, 0, 0, 1,
  );
  return out;
}

export function applyViewerPoseToNodes(nodes, spec, angleDeg) {
  const rad = angleDeg * Math.PI / 180;
  const py = spec.motion.pivot_y_mm / 1000;
  const cr = spec.motion.crank_length_mm / 1000;
  for (const part of spec.parts) {
    const node = nodes.get(part.id);
    if (!node) throw new Error(`Missing node ${part.id}`);
    if (part.role === 'rotor' || part.role === 'washer') {
      node.position.set(0, part.axis_z_mm / 1000, -py);
      node.rotation.set(-rad, 0, 0);
    } else if (part.role === 'coupler' || part.role === 'handle') {
      node.position.set(0, -cr * Math.sin(rad), -(py + cr * Math.cos(rad) - cr));
      node.rotation.set(0, 0, 0);
    } else {
      node.position.set(0, 0, 0);
      node.rotation.set(0, 0, 0);
    }
  }
}

function triangles(mesh) {
  const { index, attributes: { position } } = mesh.geometry;
  return (index?.count ?? position.count) / 3;
}

function checkMeasurements(measured, limits, label) {
  demand(measured && Object.keys(measured).length === Object.keys(limits).length, `${label}: incomplete measurements`);
  for (const [name, [min, max]] of Object.entries(limits)) {
    const value = measured[name];
    demand(Number.isFinite(value) && value >= min - 1e-8 && value <= max + 1e-8,
      `${label}: invalid ${name} clearance (${value} mm)`);
  }
}

function verifyClearances(cad, spec) {
  const { sample_clearance_mm: motion, stop_clearance_mm: stop, mounting_clearance_mm: mount } = spec.oracles;
  const { sample_minima: minima, stops, mounting } = cad.clearances_mm ?? {};
  for (const sample of cad.samples) {
    checkMeasurements(sample.clearances_mm, motion, `${sample.angle_deg}° CAD sample`);
  }
  checkMeasurements(minima, motion, 'CAD clearance minima');
  for (const name of Object.keys(motion)) {
    close(minima[name], Math.min(...cad.samples.map((sample) => sample.clearances_mm[name])), 1e-8,
      `${name} clearance minimum`);
  }
  checkMeasurements(stops, { 'shade.stop_000': stop, 'shade.stop_060': stop }, 'Hard stop');
  const screws = spec.parts.filter((part) => part.role === 'mount');
  demand(mounting && Object.keys(mounting).length === screws.length &&
    screws.length === 2 * spec.mounting.screws_per_jamb, 'incomplete mounting measurements');
  for (const screw of screws) checkMeasurements(mounting[screw.id], mount, screw.id);
}

export async function verify(out) {
  const [spec, cad, blender] = await Promise.all(['spec.json', 'cad.json', 'blender.json'].map((file) => json(out, file)));
  demand(spec.schema === 1 && spec.id === 'LW-SHADE-002', 'invalid specification');
  demand(cad.passed === true && cad.id === spec.id && cad.spec_sha256 === await digest(out, 'spec.json'), 'invalid CAD receipt');
  demand(blender.passed === true && blender.id === spec.id && blender.cad_sha256 === await digest(out, 'cad.json'), 'invalid Blender receipt');
  demand(cad.drawing_sha256 === await digest(out, 'drawing.svg'), 'drawing hash mismatch');
  const staticCount = spec.parts.filter((part) => !['rotor', 'washer', 'coupler', 'handle'].includes(part.role)).length;
  const staticPairs = staticCount * (staticCount - 1) / 2;
  const expectedPairs = spec.parts.length * (spec.parts.length - 1) / 2 - staticPairs;
  demand(cad.part_count === spec.parts.length && cad.sample_count === 13 && cad.samples.length === 13 &&
    cad.static_pairwise_checks === staticPairs && cad.pairwise_checks_per_sample === expectedPairs &&
    cad.total_pairwise_checks === staticPairs + cad.sample_count * expectedPairs, 'incomplete CAD sampling');
  const within = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
  demand(cad.samples.every((sample, index) => sample.angle_deg === index * 5 &&
    sample.pairwise_checks === expectedPairs &&
    within(sample.max_intersection_mm3, spec.oracles.non_intended_intersection_mm3) &&
    within(sample.analytic.loop_closure_error_mm, spec.oracles.loop_closure_mm) &&
    within(sample.analytic.angle_agreement_error_deg, spec.oracles.angle_agreement_deg)), 'CAD sample failed');
  close(cad.global_max_intersection_mm3, Math.max(...cad.samples.map((sample) => sample.max_intersection_mm3)),
    1e-9, 'global intersection maximum');
  verifyClearances(cad, spec);
  demand(cad.alternative_configs?.length === 2 && cad.alternative_configs.every((c) => c.passed === true),
    'alternative config CAD verification missing');
  demand(blender.glb_sha256 === await digest(out, 'shade_full.glb') &&
    blender.hero_sha256 === await digest(out, 'hero.png') &&
    blender.closeup_sha256 === await digest(out, 'closeup.png') &&
    blender.exploded_sha256 === await digest(out, 'exploded.png'), 'Blender asset hash mismatch');
  for (const pose of spec.poses) {
    demand(cad.poses[pose.id]?.step_sha256 === await digest(out, `${pose.id}.step`),
      `${pose.id}: STEP hash mismatch`);
  }

  const bytes = await readFile(join(out, 'shade_full.glb'));
  const gltf = await new GLTFLoader().parseAsync(slice(bytes), '');
  gltf.scene.updateMatrixWorld(true);
  const nodes = new Map();
  gltf.scene.traverse((node) => {
    if (node.isMesh) {
      demand(!nodes.has(node.userData.part_id), `duplicate GLB ID ${node.userData.part_id}`);
      nodes.set(node.userData.part_id, node);
    }
  });
  const expectedIds = spec.parts.map((part) => part.id).sort();
  demand(JSON.stringify([...nodes.keys()].sort()) === JSON.stringify(expectedIds), 'unexpected GLB component IDs');

  // Check rest bounds and triangle counts for all parts.
  const parts = {};
  for (const part of spec.parts) {
    const mesh = nodes.get(part.id);
    const box = new Box3().setFromObject(mesh);
    const actual = [box.min, box.max].map((v) => v.toArray().map((n) => n * 1000));
    const expected = expectedBoundsMm(part, cad, spec);
    actual.flatMap((point) => point).forEach((value, index) =>
      close(value, expected.flatMap((point) => point)[index], spec.oracles.glb_position_mm, `${part.id} GLB bounds`));
    const count = triangles(mesh);
    demand(count === blender.parts[part.id].triangles, `${part.id}: GLB triangle count mismatch`);
    const position = new Vector3();
    mesh.getWorldPosition(position);
    parts[part.id] = { bounds_mm: actual, triangles: count, world_position_m: position.toArray() };
  }

  // 2. Check posed GLB world matrices against STEPCAF signed matrices across all 3 reference poses
  const poseChecks = {};
  const posTolMm = spec.oracles.glb_pose_transform_mm;
  for (const pose of spec.poses) {
    applyViewerPoseToNodes(nodes, spec, pose.angle_deg);
    gltf.scene.updateMatrixWorld(true);
    let maxRotErr = 0;
    let maxPosErrMm = 0;
    for (const part of spec.parts) {
      const mesh = nodes.get(part.id);
      const wantMat = cadMatrixToGlbMatrix(cad.poses[pose.id].world_from_local_cad[part.id]);
      const got = mesh.matrixWorld.elements;
      const want = wantMat.elements;
      // Column-major indices: translation is 12,13,14; rotation 3x3 is 0,1,2, 4,5,6, 8,9,10
      for (const idx of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
        const err = Math.abs(got[idx] - want[idx]);
        maxRotErr = Math.max(maxRotErr, err);
        close(got[idx], want[idx], 1e-4, `${pose.id}/${part.id} rotation[${idx}]`);
      }
      for (const idx of [12, 13, 14]) {
        const errMm = Math.abs(got[idx] - want[idx]) * 1000;
        maxPosErrMm = Math.max(maxPosErrMm, errMm);
        close(got[idx] * 1000, want[idx] * 1000, posTolMm, `${pose.id}/${part.id} translation_mm[${idx}]`);
      }
    }
    poseChecks[pose.id] = {
      angle_deg: pose.angle_deg,
      parts_checked: spec.parts.length,
      max_rotation_entry_error: maxRotErr,
      max_translation_error_mm: maxPosErrMm,
    };
  }

  return {
    schema: 2,
    id: spec.id,
    passed: true,
    units: 'm',
    axes: '[X,Z,-Y]',
    spec,
    glb_sha256: blender.glb_sha256,
    hero_sha256: blender.hero_sha256,
    closeup_sha256: blender.closeup_sha256,
    exploded_sha256: blender.exploded_sha256,
    drawing_sha256: cad.drawing_sha256,
    cad_sha256: blender.cad_sha256,
    cad_provenance: cad.provenance,
    clearances_mm: cad.clearances_mm,
    part_count: spec.parts.length,
    sample_count: cad.sample_count,
    pairwise_checks: cad.total_pairwise_checks,
    brep_evaluations: cad.total_brep_evaluations,
    global_max_intersection_mm3: cad.global_max_intersection_mm3,
    pose_transform_checks: poseChecks,
    parts,
  };
}

export async function verifyNegatives(out) {
  const cases = [];
  const spec = await json(out, 'spec.json');
  async function expectRejected(name, mutate, pattern) {
    const dir = await mkdtemp(join(tmpdir(), 'lw-shade-002-neg-'));
    try {
      for (const file of ['spec.json', 'cad.json', 'blender.json', 'shade_full.glb', 'hero.png', 'closeup.png', 'exploded.png', 'drawing.svg',
        ...spec.poses.map((pose) => `${pose.id}.step`)]) {
        await cp(join(out, file), join(dir, file));
      }
      await mutate(dir);
      let error = null;
      try { await verify(dir); } catch (err) { error = err; }
      demand(error && pattern.test(error.message), `Negative control "${name}" was not rejected (got: ${error?.message ?? 'PASSED'})`);
      cases.push({ name, passed: true, error: error.message });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  await expectRejected('invalid measured clearance with internally consistent receipt hashes', async (dir) => {
    const cad = await json(dir, 'cad.json');
    cad.samples[1].clearances_mm.shaft_support_radial = 0.10;
    await writeFile(join(dir, 'cad.json'), JSON.stringify(cad, null, 2) + '\n');
    const blender = await json(dir, 'blender.json');
    blender.cad_sha256 = await digest(dir, 'cad.json');
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /invalid shaft_support_radial clearance/);

  await expectRejected('reference STEP bytes substituted', async (dir) => {
    await cp(join(dir, 'pose_000.step'), join(dir, 'nominal_025.step'));
  }, /nominal_025: STEP hash mismatch/);

  await expectRejected('incorrect loop closure in cad.json', async (dir) => {
    const cad = await json(dir, 'cad.json');
    cad.samples[5].analytic.loop_closure_error_mm = 1.0;
    await writeFile(join(dir, 'cad.json'), JSON.stringify(cad, null, 2) + '\n');
    const blender = await json(dir, 'blender.json');
    blender.cad_sha256 = await digest(dir, 'cad.json');
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /CAD sample failed/);

  await expectRejected('out-of-tolerance GLB bounds (>0.5 mm)', async (dir) => {
    const cad = await json(dir, 'cad.json');
    cad.parts['shade.coupler'].cad.bounds_mm[0][1] += 2.0;
    await writeFile(join(dir, 'cad.json'), JSON.stringify(cad, null, 2) + '\n');
    const blender = await json(dir, 'blender.json');
    blender.cad_sha256 = await digest(dir, 'cad.json');
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /GLB bounds/);

  await expectRejected('corrupted posed STEP transform vs GLB pose', async (dir) => {
    const cad = await json(dir, 'cad.json');
    cad.poses.nominal_025.world_from_local_cad['shade.coupler'][2][3] += 2.0;
    await writeFile(join(dir, 'cad.json'), JSON.stringify(cad, null, 2) + '\n');
    const blender = await json(dir, 'blender.json');
    blender.cad_sha256 = await digest(dir, 'cad.json');
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /translation_mm/);

  await expectRejected('invalid component ID in spec.json', async (dir) => {
    const spec = await json(dir, 'spec.json');
    spec.parts[0].id = 'window.unexpected_id';
    await writeFile(join(dir, 'spec.json'), JSON.stringify(spec, null, 2) + '\n');
    const cad = await json(dir, 'cad.json');
    cad.spec_sha256 = await digest(dir, 'spec.json');
    await writeFile(join(dir, 'cad.json'), JSON.stringify(cad, null, 2) + '\n');
    const blender = await json(dir, 'blender.json');
    blender.cad_sha256 = await digest(dir, 'cad.json');
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /unexpected GLB component IDs/);

  await expectRejected('tampered GLB hash in blender.json', async (dir) => {
    const blender = await json(dir, 'blender.json');
    blender.glb_sha256 = '0'.repeat(64);
    await writeFile(join(dir, 'blender.json'), JSON.stringify(blender, null, 2) + '\n');
  }, /Blender asset hash mismatch/);

  return { schema: 1, id: 'LW-SHADE-002', passed: true, cases };
}
