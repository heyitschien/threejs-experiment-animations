const demand = (condition, message) => { if (!condition) throw new Error(message); };
const sha256 = async (bytes) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  (byte) => byte.toString(16).padStart(2, '0'),
).join('');

async function fetchBytes(file) {
  const response = await fetch(new URL(`./assets/${file}`, document.baseURI));
  demand(response.ok, `${file}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

function parse(bytes) {
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function loadEvidence(asset) {
  demand(/^[a-zA-Z0-9_-]+\.glb$/.test(asset), 'Invalid GLB filename');
  demand(globalThis.crypto?.subtle, 'Evidence verification requires a secure browser context');
  const [manifestBytes, specBytes, receiptBytes, modelBytes] = await Promise.all(
    ['manifest.json', 'spec.json', 'geometry.json', asset].map(fetchBytes),
  );
  demand(await sha256(manifestBytes) === __LW_MANIFEST_SHA256__, 'Evidence manifest hash mismatch');
  const manifest = parse(manifestBytes);
  demand(manifest.schema === 2 && manifest.passed === true && manifest.id === 'LW-SHADE-002',
    'Invalid evidence manifest');
  const payloads = { 'spec.json': specBytes, 'geometry.json': receiptBytes, 'shade_full.glb': modelBytes };
  await Promise.all(Object.entries(payloads).map(async ([name, bytes]) => {
    demand(await sha256(bytes) === manifest.files?.[name], `${name} hash mismatch`);
  }));

  const spec = parse(specBytes);
  const receipt = parse(receiptBytes);
  const ids = spec.parts.map((part) => part.id);
  demand(spec.schema === 1 && spec.revision === manifest.revision &&
    spec.id === manifest.id && receipt.schema === 2 && receipt.id === spec.id && receipt.passed === true &&
    receipt.glb_sha256 === manifest.files['shade_full.glb'] &&
    receipt.cad_sha256 === manifest.files['cad.json'] &&
    receipt.part_count === ids.length && new Set(ids).size === ids.length &&
    receipt.sample_count === spec.motion.sample_angles_deg.length &&
    Number.isFinite(receipt.global_max_intersection_mm3) && receipt.global_max_intersection_mm3 >= 0 &&
    receipt.global_max_intersection_mm3 <= spec.oracles.non_intended_intersection_mm3 &&
    Object.keys(receipt.parts).length === ids.length &&
    ids.every((id) => {
      const part = receipt.parts[id];
      return Number.isInteger(part?.triangles) && part.triangles > 0 &&
        part.bounds_mm?.length === 2 && part.bounds_mm.every((p) => p.length === 3 && p.every(Number.isFinite)) &&
        part.bounds_mm[1].every((high, i) => high >= part.bounds_mm[0][i]);
    }), 'Invalid geometry receipt');
  return { spec, receipt, modelBytes };
}
