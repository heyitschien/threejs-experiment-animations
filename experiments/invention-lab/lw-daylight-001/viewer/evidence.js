/**
 * Cryptographic dataset & frozen-CAD bundle verifier for LW-DAYLIGHT-001.
 *
 * Rejects fail-closed on:
 * - Missing assets (HTTP != 200)
 * - Stale or tampered manifest / JSON / GLB SHA-256 digests
 * - Incomplete or mixed-version bundles (mismatched bundle_id or scenario_sha256)
 * - Failed scientific gates (M1 cross-check, convergence audit, negative controls)
 * - Missing sky cases, window states, or sensor arrays (must be exact 285 finite >= 0 lux)
 */

const demand = (condition, message) => {
  if (!condition) throw new Error(message);
};

export const REQUIRED_SKY_CASES = ['la_equinox_noon_pst', 'la_winter_noon_pst'];
export const REQUIRED_WINDOW_STATES = ['slats_removed', 'pose_000', 'nominal_025', 'pose_060'];
export const EXPECTED_SENSOR_COUNT = 285;

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchBytes(relPath) {
  const response = await fetch(new URL(relPath, document.baseURI), { cache: 'no-store' });
  demand(response.ok, `${relPath}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

const parseJson = (bytes) => JSON.parse(new TextDecoder().decode(bytes));

export function validateDatasetIntegrity(manifest, roomGeometry, results, shadeManifest) {
  demand(
    manifest?.schema_version === 1 && manifest?.id === 'LW-DAYLIGHT-001' && manifest?.status === 'PASS',
    'Invalid or failed LW-DAYLIGHT-001 manifest',
  );
  demand(
    shadeManifest?.schema === 2 && shadeManifest?.id === 'LW-SHADE-002' && shadeManifest?.passed === true,
    'Invalid frozen LW-SHADE-002 manifest',
  );
  demand(
    typeof manifest.bundle_id === 'string' && manifest.bundle_id.startsWith('lw-daylight-001-'),
    'Missing content-addressed bundle_id in manifest',
  );
  demand(
    roomGeometry?.bundle_id === manifest.bundle_id && results?.bundle_id === manifest.bundle_id,
    'Mixed-version dataset detected: bundle_id mismatch across manifest, room_geometry, and illuminance_results',
  );
  demand(
    roomGeometry?.scenario_sha256 === manifest.scenario_sha256 &&
      results?.scenario_sha256 === manifest.scenario_sha256,
    'Mixed-version dataset detected: scenario_sha256 mismatch across bundle files',
  );

  const frozenGlbSha = shadeManifest.files?.['shade_full.glb'];
  demand(Boolean(frozenGlbSha), 'Missing shade_full.glb hash in frozen manifest');
  demand(
    roomGeometry?.window_mount?.glb_sha256 === frozenGlbSha &&
      manifest?.verified_cad_source_hashes?.['experiments/invention-lab/lw-shade-002/public/assets/shade_full.glb'] ===
        frozenGlbSha,
    'GLB provenance mismatch between LW-DAYLIGHT-001 bundle and frozen LW-SHADE-002',
  );

  demand(results?.status === 'PASS', 'Scientific illuminance results did not pass all gates');
  demand(results?.m1_direct_crosscheck?.passed === true, 'M1 direct-beam cross-check did not pass');
  demand(results?.convergence_audit?.passed === true, 'Radiance convergence audit did not pass');
  demand(results?.negative_controls?.passed === true, 'Negative controls did not pass');

  const sensors = roomGeometry?.sensor_grid?.sensors;
  demand(
    Array.isArray(sensors) && sensors.length === EXPECTED_SENSOR_COUNT,
    `Expected ${EXPECTED_SENSOR_COUNT} workplane sensors, found ${sensors?.length}`,
  );

  const compContract = roomGeometry?.simulation_component_contract;
  demand(
    Array.isArray(compContract?.slats_removed_hidden_part_ids) &&
      compContract.slats_removed_hidden_part_ids.length === 13 &&
      compContract.slats_removed_retained_opaque_count === 35,
    'Invalid simulation component contract in room_geometry.json',
  );

  for (const skyId of REQUIRED_SKY_CASES) {
    const sky = results?.sky_cases?.[skyId];
    demand(Boolean(sky), `Incomplete dataset: missing sky case ${skyId}`);
    demand(sky.single_sun_verification?.source_sun_count === 1, `${skyId}: single-sun invariant failed`);
    for (const stateId of REQUIRED_WINDOW_STATES) {
      const st = sky?.states?.[stateId];
      demand(Boolean(st), `Incomplete dataset: missing ${skyId}/${stateId}`);
      for (const layer of ['direct_only', 'standard_total']) {
        const arr = st?.[layer]?.sensor_lux;
        demand(
          Array.isArray(arr) && arr.length === EXPECTED_SENSOR_COUNT,
          `Incomplete sensor array in ${skyId}/${stateId}/${layer}`,
        );
        for (let i = 0; i < arr.length; i += 1) {
          demand(
            typeof arr[i] === 'number' && Number.isFinite(arr[i]) && arr[i] >= 0,
            `Invalid lux reading at ${skyId}/${stateId}/${layer}[${i}]`,
          );
        }
      }
    }
  }
}

export async function loadVerifiedBundle({
  expectedDaylightManifestSha = __LW_DAYLIGHT_MANIFEST_SHA256__,
  expectedShadeManifestSha = __LW_SHADE_MANIFEST_SHA256__,
} = {}) {
  demand(globalThis.crypto?.subtle, 'Cryptographic verification requires a secure browser context (127.0.0.1 / HTTPS)');

  const [
    daylightManifestBytes,
    roomGeomBytes,
    resultsBytes,
    shadeManifestBytes,
    shadeSpecBytes,
    glbBytes,
  ] = await Promise.all([
    fetchBytes('./data/manifest.json'),
    fetchBytes('./data/room_geometry.json'),
    fetchBytes('./data/illuminance_results.json'),
    fetchBytes('./frozen/manifest.json'),
    fetchBytes('./frozen/spec.json'),
    fetchBytes('./frozen/shade_full.glb'),
  ]);

  const actualDaylightManifestSha = await sha256Hex(daylightManifestBytes);
  demand(
    actualDaylightManifestSha === expectedDaylightManifestSha,
    `Stale or tampered data/manifest.json (expected ${expectedDaylightManifestSha.slice(0, 12)}, got ${actualDaylightManifestSha.slice(0, 12)})`,
  );

  const actualShadeManifestSha = await sha256Hex(shadeManifestBytes);
  demand(
    actualShadeManifestSha === expectedShadeManifestSha,
    `Stale or tampered frozen/manifest.json (expected ${expectedShadeManifestSha.slice(0, 12)}, got ${actualShadeManifestSha.slice(0, 12)})`,
  );

  const manifest = parseJson(daylightManifestBytes);
  const shadeManifest = parseJson(shadeManifestBytes);

  const daylightFiles = [
    ['room_geometry.json', roomGeomBytes],
    ['illuminance_results.json', resultsBytes],
  ];
  for (const [name, bytes] of daylightFiles) {
    const meta = manifest.outputs?.[name];
    demand(meta?.sha256 && meta?.bytes === bytes.byteLength, `data/${name} size/manifest metadata mismatch`);
    const actual = await sha256Hex(bytes);
    demand(actual === meta.sha256, `data/${name} SHA-256 mismatch (stale or incomplete dataset)`);
  }

  const shadeFiles = [
    ['spec.json', shadeSpecBytes],
    ['shade_full.glb', glbBytes],
  ];
  for (const [name, bytes] of shadeFiles) {
    const expected = shadeManifest.files?.[name];
    demand(Boolean(expected), `frozen/manifest.json missing ${name}`);
    const actual = await sha256Hex(bytes);
    demand(actual === expected, `frozen/${name} SHA-256 mismatch`);
  }

  const roomGeometry = parseJson(roomGeomBytes);
  const results = parseJson(resultsBytes);
  const shadeSpec = parseJson(shadeSpecBytes);

  validateDatasetIntegrity(manifest, roomGeometry, results, shadeManifest);

  return {
    manifest,
    roomGeometry,
    results,
    shadeManifest,
    shadeSpec,
    glbBytes,
    verifiedHashes: {
      daylightManifest: actualDaylightManifestSha,
      shadeManifest: actualShadeManifestSha,
      glb: shadeManifest.files['shade_full.glb'],
    },
  };
}
