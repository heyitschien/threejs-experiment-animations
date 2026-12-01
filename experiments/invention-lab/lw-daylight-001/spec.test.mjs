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
import {
  compareFootprintToRadianceSensors,
  computeAnalyticalFootprint,
  computeDirectionalLightPosition,
  ROOM_CENTER_THREEJS,
  sunVectorFromAltAz,
  verifyDirectionalLightAlignment,
} from './viewer/sunlight-math.js';
import {
  feetToMeters,
  footCandlesToLux,
  formatFeetInches,
  formatIlluminance,
  formatLength,
  inchesToMm,
  LUX_PER_FOOTCANDLE,
  luxToFootCandles,
  METERS_PER_FOOT,
  metersToFeet,
  metersToFeetInches,
  MM_PER_INCH,
  mmToInches,
} from './viewer/units.js';
import { SEVEN_LESSONS } from './viewer/lessons.js';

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

  const mixedRoom = structuredClone(roomGeometry);
  mixedRoom.bundle_id = 'lw-daylight-001-stale00000000000';
  assert.throws(() => validateDatasetIntegrity(manifest, mixedRoom, results, shadeManifest), /bundle_id mismatch/);

  const mixedResults = structuredClone(results);
  mixedResults.scenario_sha256 = '0'.repeat(64);
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, mixedResults, shadeManifest), /scenario_sha256 mismatch/);

  const incompleteResults = structuredClone(results);
  delete incompleteResults.sky_cases[REQUIRED_SKY_CASES[0]].states[REQUIRED_WINDOW_STATES[3]];
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, incompleteResults, shadeManifest), /Incomplete dataset/);

  const shortResults = structuredClone(results);
  shortResults.sky_cases[REQUIRED_SKY_CASES[0]].states.nominal_025.standard_total.sensor_lux.pop();
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, shortResults, shadeManifest), /Incomplete sensor array/);

  const tamperedShade = structuredClone(shadeManifest);
  tamperedShade.files['shade_full.glb'] = 'f'.repeat(64);
  assert.throws(() => validateDatasetIntegrity(manifest, roomGeometry, results, tamperedShade), /GLB provenance mismatch/);
});

test('Three.js directional sunlight vector matches committed Ladybug optical vectors precisely', () => {
  const results = readJson(resolve(dataDir, 'illuminance_results.json'));
  for (const skyId of REQUIRED_SKY_CASES) {
    const sun = results.sky_cases[skyId].sun;
    const derived = sunVectorFromAltAz(sun.altitude_deg, sun.azimuth_deg);
    for (let i = 0; i < 3; i += 1) {
      assert.ok(
        Math.abs(derived[i] - sun.sun_vector_toward_sun[i]) < 1e-6,
        `${skyId}: sunVectorFromAltAz[${i}] mismatch (${derived[i]} vs ${sun.sun_vector_toward_sun[i]})`,
      );
    }

    const lightPos = computeDirectionalLightPosition(ROOM_CENTER_THREEJS, sun.sun_vector_toward_sun, 10.0);
    const alignment = verifyDirectionalLightAlignment(lightPos, ROOM_CENTER_THREEJS, sun.sun_vector_toward_sun);
    assert.ok(alignment.angularErrorDeg < 1e-4, `${skyId}: directional light error ${alignment.angularErrorDeg} deg`);
    assert.ok(alignment.actualThreejsUnit[1] > 0, `${skyId}: sun must be above horizon (+Y in Three.js)`);
    assert.ok(alignment.actualThreejsUnit[2] > 0, `${skyId}: south sun must be outdoors (+Z in Three.js)`);
  }
});

test('analytical aperture footprint matches floor, workplane, 3D azimuth, and north-wall clipping', () => {
  const roomGeometry = readJson(resolve(dataDir, 'room_geometry.json'));
  const results = readJson(resolve(dataDir, 'illuminance_results.json'));
  const aperture = roomGeometry.window_mount.glazing_aperture_optical_m;
  const roomBounds = roomGeometry.room_bounds_optical_m;

  // 1. Equinox floor & workplane
  const eqSun = results.sky_cases.la_equinox_noon_pst.sun;
  const eqFloor = computeAnalyticalFootprint({
    altitudeDeg: eqSun.altitude_deg,
    azimuthDeg: eqSun.azimuth_deg,
    sunVectorOptical: eqSun.sun_vector_toward_sun,
    aperture,
    roomBounds,
    planeZ_m: 0.0,
  });
  assert.equal(eqFloor.entersSouthAperture, true);
  assert.ok(Math.abs(eqFloor.nearY_m - 0.5425) < 0.001, `Equinox floor near=${eqFloor.nearY_m}`);
  assert.ok(Math.abs(eqFloor.farY_m - 1.2438) < 0.001, `Equinox floor far=${eqFloor.farY_m}`);
  assert.equal(eqFloor.hitsNorthWall, false);

  const eqWork = computeAnalyticalFootprint({
    altitudeDeg: eqSun.altitude_deg,
    azimuthDeg: eqSun.azimuth_deg,
    sunVectorOptical: eqSun.sun_vector_toward_sun,
    aperture,
    roomBounds,
    planeZ_m: 0.8,
  });
  assert.ok(Math.abs(eqWork.nearY_m - 0.0132) < 0.001, `Equinox workplane near=${eqWork.nearY_m}`);
  assert.ok(Math.abs(eqWork.farY_m - 0.7145) < 0.001, `Equinox workplane far=${eqWork.farY_m}`);

  // 2. Winter floor & workplane (includes 2.36 deg westward azimuth -> eastward indoor shift)
  const winSun = results.sky_cases.la_winter_noon_pst.sun;
  const winFloor = computeAnalyticalFootprint({
    altitudeDeg: winSun.altitude_deg,
    azimuthDeg: winSun.azimuth_deg,
    sunVectorOptical: winSun.sun_vector_toward_sun,
    aperture,
    roomBounds,
    planeZ_m: 0.0,
  });
  assert.ok(Math.abs(winFloor.nearY_m - 1.2860) < 0.001, `Winter floor near=${winFloor.nearY_m}`);
  assert.ok(Math.abs(winFloor.farY_m - 2.9484) < 0.001, `Winter floor far=${winFloor.farY_m}`);
  assert.ok(winFloor.xShiftFar_m > 0.11 && winFloor.xShiftFar_m < 0.13, `Winter eastward shift=${winFloor.xShiftFar_m}`);

  // 3. Low sun (20 deg, due South) hits North back wall (Y = 5.0 m)
  const lowSun = computeAnalyticalFootprint({
    altitudeDeg: 20.0,
    azimuthDeg: 180.0,
    aperture,
    roomBounds,
    planeZ_m: 0.0,
  });
  assert.equal(lowSun.hitsNorthWall, true);
  assert.ok(lowSun.farY_m > 5.1, `20 deg unclipped reach should exceed 5 m, got ${lowSun.farY_m}`);
  assert.ok(lowSun.clippedFarY_m <= 5.0001, 'Clipped footprint must stay within 5.0 m room depth');
  assert.ok(lowSun.northWallHeadHitZ_m > 0.05 && lowSun.northWallHeadHitZ_m < 0.10);

  // 4. Sun behind south wall (North-East, az=45 deg) does not enter south aperture
  const behind = computeAnalyticalFootprint({
    altitudeDeg: 35.0,
    azimuthDeg: 45.0,
    aperture,
    roomBounds,
    planeZ_m: 0.0,
  });
  assert.equal(behind.entersSouthAperture, false);
});

test('analytical 3D ray projection matches committed Radiance direct-only (-ab 0) sensors 285/285', () => {
  const roomGeometry = readJson(resolve(dataDir, 'room_geometry.json'));
  const results = readJson(resolve(dataDir, 'illuminance_results.json'));
  const aperture = roomGeometry.window_mount.glazing_aperture_optical_m;
  const sensors = roomGeometry.sensor_grid.sensors;

  const expectedLit = {
    la_equinox_noon_pst: 10,
    la_winter_noon_pst: 27,
  };

  for (const skyId of REQUIRED_SKY_CASES) {
    const sky = results.sky_cases[skyId];
    const sunVec = sky.sun.sun_vector_toward_sun;

    // Exact 285/285 match for slats_removed
    const baseCmp = compareFootprintToRadianceSensors({
      sunVectorOptical: sunVec,
      aperture,
      sensors,
      directLuxArray: sky.states.slats_removed.direct_only.sensor_lux,
    });
    assert.equal(baseCmp.analyticalLitCount, expectedLit[skyId], `${skyId}: ideal lit count`);
    assert.equal(baseCmp.radianceLitCount, expectedLit[skyId], `${skyId}: radiance slats_removed lit count`);
    assert.equal(baseCmp.exactMatch, true, `${skyId}: expected exact 285/285 sensor agreement`);

    // For ALL 4 CAD states, zero Radiance direct sensors may ever appear outside the analytical glazing beam
    for (const stateId of REQUIRED_WINDOW_STATES) {
      const cmp = compareFootprintToRadianceSensors({
        sunVectorOptical: sunVec,
        aperture,
        sensors,
        directLuxArray: sky.states[stateId].direct_only.sensor_lux,
      });
      assert.equal(
        cmp.radianceOutsideAnalyticalCount,
        0,
        `${skyId}/${stateId}: direct-sun leak outside analytical aperture`,
      );
    }
  }
});

test('Metric / US customary unit conversions are exact and round-trip invariant', () => {
  assert.equal(METERS_PER_FOOT, 0.3048);
  assert.equal(MM_PER_INCH, 25.4);
  assert.equal(LUX_PER_FOOTCANDLE, 10.7639104167);

  // Known reference conversions
  assert.ok(Math.abs(metersToFeet(0.3048) - 1.0) < 1e-12);
  assert.ok(Math.abs(metersToFeet(4.0) - 13.123359580052494) < 1e-9);
  assert.ok(Math.abs(mmToInches(25.4) - 1.0) < 1e-12);
  assert.ok(Math.abs(luxToFootCandles(10.7639104167) - 1.0) < 1e-12);
  assert.ok(Math.abs(luxToFootCandles(300) - 27.870912029) < 1e-6);

  // Round-trip invariance
  for (const m of [0, 0.25, 0.8, 1.2438, 2.7, 5.0]) {
    assert.ok(Math.abs(feetToMeters(metersToFeet(m)) - m) < 1e-12);
  }
  for (const mm of [4, 26, 51, 60, 76, 80]) {
    assert.ok(Math.abs(inchesToMm(mmToInches(mm)) - mm) < 1e-12);
  }
  for (const lx of [0, 150, 300, 1021.66, 2775.08, 41900.34]) {
    assert.ok(Math.abs(footCandlesToLux(luxToFootCandles(lx)) - lx) < 1e-9);
  }

  // Carry-over boundary in feet/inches formatting (never prints 0' 12")
  assert.deepEqual(metersToFeetInches(0.3047, 0), { sign: 1, feet: 1, inches: 0 });
  assert.equal(formatFeetInches(0.3047, 0), "1' 0\"");
  assert.equal(formatLength(1.2438, 'metric'), '1.24 m');
  assert.equal(formatLength(1.2438, 'us'), '4.08 ft');
  assert.equal(formatIlluminance(1021.66, 'metric'), '1,022 lux');
  assert.equal(formatIlluminance(1021.66, 'us'), '94.9 fc');
});

test('seven-lesson walkthrough defines all 7 ordered lessons with valid viewer actions', () => {
  assert.equal(SEVEN_LESSONS.length, 7);
  SEVEN_LESSONS.forEach((lesson, idx) => {
    assert.equal(lesson.number, idx + 1);
    assert.ok(lesson.title.length > 5);
    assert.ok(lesson.summary.length > 40);
    assert.ok(lesson.takeaway.length > 20);
    if (lesson.action.sky) assert.ok(REQUIRED_SKY_CASES.includes(lesson.action.sky));
    if (lesson.action.windowState) assert.ok(REQUIRED_WINDOW_STATES.includes(lesson.action.windowState));
  });
});
