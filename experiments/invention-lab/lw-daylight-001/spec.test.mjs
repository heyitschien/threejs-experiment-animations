import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  EXPECTED_SENSOR_COUNT,
  REQUIRED_SKY_CASES,
  REQUIRED_WINDOW_STATES,
  validateDatasetIntegrity,
} from './viewer/evidence.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const dataDir = resolve(here, 'public/data');
const shadeDir = resolve(here, '../lw-shade-002/public/assets');

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

test('committed LW-DAYLIGHT-001 dataset passes full cryptographic and cross-file validation', () => {
  const manifest = readJson(resolve(dataDir, 'manifest.json'));
  const roomGeometry = readJson(resolve(dataDir, 'room_geometry.json'));
  const results = readJson(resolve(dataDir, 'illuminance_results.json'));
  const shadeManifest = readJson(resolve(shadeDir, 'manifest.json'));

  // Verify every output file SHA-256 and byte length matches manifest.json
  for (const [fname, meta] of Object.entries(manifest.outputs)) {
    const fpath = resolve(dataDir, fname);
    assert.equal(sha256(fpath), meta.sha256, `SHA-256 mismatch on ${fname}`);
    assert.equal(readFileSync(fpath).byteLength, meta.bytes, `Byte size mismatch on ${fname}`);
  }

  validateDatasetIntegrity(manifest, roomGeometry, results, shadeManifest);
});

test('coordinate mapping [X, Z, -Y], GLB placement, and slats_removed simulation contract match', () => {
  const roomGeometry = readJson(resolve(dataDir, 'room_geometry.json'));
  assert.deepEqual(roomGeometry.window_mount.glb_position_threejs_m, [-0.6, 0.6, 0.0]);
  assert.deepEqual(roomGeometry.room_bounds_optical_m.dimensions_xyz_m, [4.0, 5.0, 2.7]);
  assert.deepEqual(roomGeometry.room_bounds_threejs_m.x, [-2.0, 2.0]);
  assert.deepEqual(roomGeometry.room_bounds_threejs_m.y, [0.0, 2.7]);
  assert.equal(roomGeometry.room_bounds_threejs_m.z[0], -5.0);
  assert.equal(roomGeometry.room_bounds_threejs_m.z[1] + 0, 0.0);

  const sensors = roomGeometry.sensor_grid.sensors;
  assert.equal(sensors.length, EXPECTED_SENSOR_COUNT);
  for (const s of sensors) {
    const [rx, ry, rz] = s.position_room_m;
    const [tx, ty, tz] = s.position_threejs_m;
    assert.equal(tx, rx);
    assert.equal(ty, rz);
    assert.equal(tz, -ry);
    assert.equal(rz, 0.8);
  }

  const contract = roomGeometry.simulation_component_contract;
  assert.equal(contract.total_cad_solids, 51);
  assert.equal(contract.slats_removed_hidden_part_ids.length, 13);
  assert.equal(contract.slats_removed_retained_opaque_count, 35);
  assert.ok(contract.slats_removed_hidden_part_ids.every((id) => id.startsWith('shade.slat_rotor_')));
});

test('validateDatasetIntegrity rejects mixed-version, incomplete, or GLB-mismatched bundles', () => {
  const manifest = readJson(resolve(dataDir, 'manifest.json'));
  const roomGeometry = readJson(resolve(dataDir, 'room_geometry.json'));
  const results = readJson(resolve(dataDir, 'illuminance_results.json'));
  const shadeManifest = readJson(resolve(shadeDir, 'manifest.json'));

  // 1. Mixed-version bundle_id rejected
  const mixedRoom = structuredClone(roomGeometry);
  mixedRoom.bundle_id = 'lw-daylight-001-stale00000000000';
  assert.throws(() => validateDatasetIntegrity(manifest, mixedRoom, results, shadeManifest), /bundle_id mismatch/);

  // 2. Mixed-version scenario_sha256 rejected
  const mixedResults = structuredClone(results);
  mixedResults.scenario_sha256 = '0'.repeat(64);
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, mixedResults, shadeManifest), /scenario_sha256 mismatch/);

  // 3. Incomplete dataset (missing window state) rejected
  const incompleteResults = structuredClone(results);
  delete incompleteResults.sky_cases[REQUIRED_SKY_CASES[0]].states[REQUIRED_WINDOW_STATES[3]];
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, incompleteResults, shadeManifest), /Incomplete dataset/);

  // 4. Truncated sensor array rejected
  const shortResults = structuredClone(results);
  shortResults.sky_cases[REQUIRED_SKY_CASES[0]].states.nominal_025.standard_total.sensor_lux.pop();
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, shortResults, shadeManifest), /Incomplete sensor array/);

  // 5. GLB hash mismatch rejected
  const tamperedShade = structuredClone(shadeManifest);
  tamperedShade.files['shade_full.glb'] = 'f'.repeat(64);
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, results, tamperedShade), /GLB provenance mismatch/);
});
