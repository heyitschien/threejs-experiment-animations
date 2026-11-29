import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, relative, resolve } from 'node:path';

const demand = (value, message) => { if (!value) throw new Error(message); };
const CLOUDFLARE_MAX_FILE_BYTES = 25 * 1024 * 1024;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.step': 'application/step',
};

async function measureStaticBundle(root) {
  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const info = await stat(full);
        files.push({ path: relative(root, full), bytes: info.size });
      }
    }
  }
  await walk(root);
  files.sort((a, b) => b.bytes - a.bytes);
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const largest = files[0] ?? { path: null, bytes: 0 };
  return {
    file_count: files.length,
    total_bytes: totalBytes,
    max_file: largest.path,
    max_file_bytes: largest.bytes,
    cloudflare_25mib_limit_ok: largest.bytes < CLOUDFLARE_MAX_FILE_BYTES,
  };
}

export async function serve(root, mountPrefix = '') {
  const base = resolve(root);
  const prefix = mountPrefix ? '/' + mountPrefix.replace(/^\/+|\/+$/g, '') : '';
  const server = createServer(async (request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (prefix) {
      if (pathname === prefix) return response.writeHead(302, { Location: `${prefix}/` }).end();
      if (!pathname.startsWith(`${prefix}/`)) return response.writeHead(404).end('Not found');
      pathname = pathname.slice(prefix.length);
    }
    const requested = pathname === '/' ? '/index.html' : pathname;
    const file = resolve(base, '.' + requested);
    if (!file.startsWith(base + '/') || request.method !== 'GET') return response.writeHead(404).end('Not found');
    try {
      const body = await readFile(file);
      response.writeHead(200, {
        'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      }).end(body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found');
    }
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  return {
    url: `http://127.0.0.1:${server.address().port}${prefix ? `${prefix}/` : ''}`,
    close: () => server.close(),
  };
}

export async function browserQA(dist, evidence) {
  await mkdir(evidence, { recursive: true });
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
  const { chromium } = await import('playwright');
  const cleanCopy = await mkdtemp(join(tmpdir(), 'lw-shade-002-static-'));
  await cp(resolve(dist), cleanCopy, { recursive: true });
  const spec = JSON.parse(await readFile(join(cleanCopy, 'assets/spec.json'), 'utf8'));
  const previewPackage = await measureStaticBundle(cleanCopy);
  demand(previewPackage.cloudflare_25mib_limit_ok, `Static preview exceeds 25 MiB per-file limit: ${previewPackage.max_file}`);
  const server = await serve(cleanCopy);
  const subpathServer = await serve(cleanCopy, '/lw-shade-002');
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chromium', headless: true });
    const cases = [];

    for (const profile of [
      { name: 'desktop', viewport: { width: 1440, height: 900 } },
      { name: 'mobile-emulation', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    ]) {
      const page = await browser.newPage(profile);
      const errors = [];
      const failed = [];
      const consoleErrors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('requestfailed', (request) => failed.push(request.url()));
      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

      await page.goto(server.url);
      await page.locator('#app[data-state="ready"]').waitFor({ timeout: 20_000 });
      demand(await page.locator('#app').getAttribute('data-components') === String(spec.parts.length),
        `${profile.name}: unexpected component count`);
      demand((await page.locator('#status').textContent()).includes(`${spec.parts.length} solids · 13 sampled CAD poses`),
        `${profile.name}: verified metrics not shown`);

      // Capture clean default hero view screenshot on desktop
      if (profile.name === 'desktop') {
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(evidence, 'desktop-hero.png'), fullPage: false });
      }

      // Continuous angle slider drives all 13 slats + coupler + handle identically
      await page.locator('#angle').evaluate((input) => {
        input.value = '42.5';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const motion = await page.evaluate(() => window.__LW_SHADE_002__.state());
      const wantRad = -42.5 * Math.PI / 180;
      demand(motion.slatRotationsX.length === 13 &&
        motion.slatRotationsX.every((r) => Math.abs(r - wantRad) < 1e-9),
        `${profile.name}: not all 13 slats synchronized`);
      const wantCouplerY = -0.020 * Math.sin(42.5 * Math.PI / 180);
      const wantCouplerZ = -(-0.098 + 0.020 * Math.cos(42.5 * Math.PI / 180) - 0.020);
      demand(Math.abs(motion.couplerPosition[1] - wantCouplerY) < 1e-6 &&
        Math.abs(motion.couplerPosition[2] - wantCouplerZ) < 1e-6 &&
        Math.abs(motion.handlePosition[1] - wantCouplerY) < 1e-6,
        `${profile.name}: coupler/handle kinematic mismatch`);

      // Start at the close-up to exercise auto-framing and precise camera restoration.
      await page.locator('button[data-view="closeup"]').click();
      const assembled = await page.evaluate(() => window.__LW_SHADE_002__.state());
      await page.locator('#explode').click();
      const expState = await page.evaluate(() => window.__LW_SHADE_002__.state());
      demand(expState.exploded === true && Math.abs(expState.couplerPosition[0] - 0.10) < 1e-6,
        `${profile.name}: explode failed`);
      demand(expState.activeView === 'exploded' && expState.projectedAssembly.length === 8 &&
        expState.projectedAssembly.every(([x, y, z]) => Math.abs(x) <= 0.9 && Math.abs(y) <= 0.9 && Math.abs(z) < 1),
        `${profile.name}: auto-framed assembly exceeds viewport`);
      if (profile.name === 'desktop') {
        await page.setViewportSize({ width: 850, height: 650 });
        await page.waitForFunction(() => window.__LW_SHADE_002__.state().projectedAssembly
          .every(([x, y, z]) => Math.abs(x) <= 0.9 && Math.abs(y) <= 0.9 && Math.abs(z) < 1));
        await page.setViewportSize(profile.viewport);
      }
      if (profile.name === 'desktop') {
        await page.waitForTimeout(120);
        await page.screenshot({ path: join(evidence, 'desktop-exploded.png'), fullPage: false });
      }
      await page.locator('#explode').click();
      const reassemState = await page.evaluate(() => window.__LW_SHADE_002__.state());
      demand(reassemState.exploded === false && Math.abs(reassemState.couplerPosition[0]) < 1e-9 &&
        Math.abs(reassemState.couplerPosition[1] - wantCouplerY) < 1e-6,
        `${profile.name}: reassemble did not return exact position`);
      demand(reassemState.activeView === 'closeup' &&
        reassemState.cameraPosition.every((value, i) => Math.abs(value - assembled.cameraPosition[i]) < 1e-8) &&
        reassemState.cameraTarget.every((value, i) => Math.abs(value - assembled.cameraTarget[i]) < 1e-8),
        `${profile.name}: reassembly did not restore close-up camera`);

      // Camera view presets including readable linkage close-up & interior view
      await page.locator('button[data-view="closeup"]').click();
      demand((await page.evaluate(() => window.__LW_SHADE_002__.state())).activeView === 'closeup',
        `${profile.name}: closeup preset failed`);
      if (profile.name === 'desktop') {
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(evidence, 'desktop-closeup.png'), fullPage: false });
        await page.locator('button[data-view="interior"]').click();
        await page.waitForTimeout(150);
        await page.screenshot({ path: join(evidence, 'desktop-interior.png'), fullPage: false });
      }

      // Part selection & inspector check
      await page.locator('#part-select').selectOption('shade.coupler');
      demand((await page.evaluate(() => window.__LW_SHADE_002__.state())).selectedPartId === 'shade.coupler',
        `${profile.name}: part selection failed`);
      await page.locator('#part-select').selectOption('shade.mount_right_01');
      demand((await page.locator('#part-details').textContent()).includes('Right Jamb Mounting Screw 1'),
        `${profile.name}: mounting screw inspection failed`);

      // Autoplay & Pause
      await page.locator('#play').click();
      await page.waitForTimeout(240);
      demand((await page.evaluate(() => window.__LW_SHADE_002__.state())).angle !== 42.5, `${profile.name}: autoplay failed`);
      await page.locator('#play').click();

      // Orbit drag control check
      await page.locator('button[data-view="hero"]').click();
      await page.waitForTimeout(60);
      const before = await page.locator('canvas').getAttribute('data-camera');
      const rect = await page.locator('canvas').boundingBox();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width * 0.72, rect.y + rect.height * 0.36, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction((value) => document.querySelector('canvas').dataset.camera !== value, before);

      // Sun altitude slider check
      await page.locator('#sun-alt').evaluate((input) => {
        input.value = '60';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      demand((await page.evaluate(() => window.__LW_SHADE_002__.state())).sunAltDeg === 60, `${profile.name}: sun slider failed`);

      // Reset restores 25 deg, reassembled, hero camera, cleared selection
      await page.locator('#reset').click();
      const resetState = await page.evaluate(() => window.__LW_SHADE_002__.state());
      demand(resetState.angle === 25 && resetState.exploded === false &&
        resetState.activeView === 'hero' && resetState.selectedPartId === null,
        `${profile.name}: reset failed`);

      await page.screenshot({ path: join(evidence, `${profile.name}.png`), fullPage: profile.name !== 'desktop' });
      demand(errors.length === 0 && failed.length === 0 && consoleErrors.length === 0,
        `${profile.name}: browser errors ${JSON.stringify({ errors, failed, consoleErrors })}`);
      cases.push({
        profile: profile.name,
        passed: true,
        components: spec.parts.length,
        all_13_slats_synchronized: true,
        coupler_handle_synchronized: true,
        explode_reassemble_exact: true,
        exploded_bounds_in_view: true,
        reassembled_camera_restored: true,
        mount_inspection: true,
        camera_presets: true,
        part_selection: true,
        sun_shadow_control: true,
        autoplay: true,
        orbit: true,
        reset: true,
        browser_errors: 0,
      });
      await page.close();
    }

    // Subpath mount + out-of-range angle negative controls
    const subpathPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const subErrors = [];
    const subHttpErrors = [];
    subpathPage.on('pageerror', (e) => subErrors.push(e.message));
    subpathPage.on('response', (r) => { if (r.status() >= 400) subHttpErrors.push({ url: r.url(), status: r.status() }); });
    await subpathPage.goto(subpathServer.url);
    await subpathPage.locator('#app[data-state="ready"]').waitFor({ timeout: 20_000 });
    const outOfRange = await subpathPage.evaluate(() => {
      const results = [];
      for (const bad of [-1, 61, 90]) {
        let threw = false;
        try { window.__LW_SHADE_002__.setAngle(bad); } catch (e) { threw = /Angle outside 0–60°/.test(e.message); }
        results.push({ angle: bad, rejected: threw, stayedAt: window.__LW_SHADE_002__.state().angle });
      }
      return results;
    });
    demand(subErrors.length === 0 && subHttpErrors.length === 0, `Subpath preview errors: ${JSON.stringify({ subErrors, subHttpErrors })}`);
    demand(outOfRange.every((r) => r.rejected && r.stayedAt === 25), `Out-of-range angle control failed: ${JSON.stringify(outOfRange)}`);
    await subpathPage.close();

    // Negative control: missing GLB (HTTP 404)
    const missing = await browser.newPage({ viewport: { width: 900, height: 600 } });
    const responses = [];
    missing.on('response', (response) => { if (response.status() >= 400) responses.push(response.status()); });
    await missing.goto(`${server.url}/?asset=missing.glb`);
    await missing.locator('#app[data-state="error"]').waitFor();
    demand(/Load failed/.test(await missing.locator('#status').textContent()) && responses.includes(404),
      'missing asset was not rejected');
    await missing.close();

    async function rejectReplacement(name, file, body, error) {
      const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
      try {
        await page.route(`**/assets/${file}`, (route) => route.fulfill({ status: 200, body }));
        await page.goto(server.url);
        await page.locator('#app[data-state="error"]').waitFor();
        demand(error.test(await page.locator('#status').textContent()) &&
          !(await page.locator('#angle').isEnabled()) &&
          !(await page.locator('[data-angle="0"]').isEnabled()), `${name}: viewer failed to close`);
        return { name, passed: true };
      } finally {
        await page.close();
      }
    }
    const receipt = JSON.parse(await readFile(join(cleanCopy, 'assets/geometry.json'), 'utf8'));
    const badReceipt = { ...receipt, sample_count: 0, global_max_intersection_mm3: 999, parts: {} };
    const forgedReceipt = await rejectReplacement('same-ID PASS receipt with false metrics', 'geometry.json',
      JSON.stringify(badReceipt), /geometry\.json hash mismatch/);
    const glb = await readFile(join(cleanCopy, 'assets/shade_full.glb'));
    glb[glb.length - 1] ^= 1;
    const wrongGlb = await rejectReplacement('changed GLB bytes with same part IDs', 'shade_full.glb',
      glb, /shade_full\.glb hash mismatch/);
    const manifest = await readFile(join(cleanCopy, 'assets/manifest.json'), 'utf8');
    const wrongManifest = await rejectReplacement('changed manifest bytes', 'manifest.json',
      manifest.trimEnd(), /manifest hash mismatch/);

    return {
      schema: 1,
      id: 'LW-SHADE-002',
      passed: true,
      chromium: browser.version(),
      cases,
      preview_package: { ...previewPackage, clean_dir_served: true, subpath_mount_verified: '/lw-shade-002/' },
      negative_controls: [
        { name: 'missing GLB', passed: true, http_status: 404 },
        forgedReceipt,
        wrongGlb,
        wrongManifest,
        { name: 'out-of-range angles (-1, 61, 90)', passed: true, angles: outOfRange },
      ],
      mobile_is_emulation: true,
    };
  } finally {
    try { await browser?.close(); } finally {
      server.close();
      subpathServer.close();
      await rm(cleanCopy, { recursive: true, force: true });
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dist, evidence] = process.argv.slice(2);
  browserQA(dist, evidence).then((value) => console.log(JSON.stringify(value, null, 2)), (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
