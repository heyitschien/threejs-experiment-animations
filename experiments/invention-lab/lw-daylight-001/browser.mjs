import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const demand = (value, message) => {
  if (!value) throw new Error(message);
};
const here = fileURLToPath(new URL('.', import.meta.url));
const CLOUDFLARE_MAX_FILE_BYTES = 25 * 1024 * 1024;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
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
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ok);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}${prefix ? `${prefix}/` : ''}`,
    close: () => server.close(),
  };
}

async function waitReady(page) {
  await page.waitForFunction(() => {
    const r = document.getElementById('app')?.dataset.ready;
    return r === 'true' || r === 'error';
  }, { timeout: 20000 });
  return page.evaluate(() => document.getElementById('app')?.dataset.ready);
}

export async function browserQA(dist, evidence) {
  await mkdir(evidence, { recursive: true });
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
  const { chromium } = await import('playwright');
  const cleanCopy = await mkdtemp(join(tmpdir(), 'lw-daylight-001-static-'));
  await cp(resolve(dist), cleanCopy, { recursive: true });
  const previewPackage = await measureStaticBundle(cleanCopy);
  demand(previewPackage.cloudflare_25mib_limit_ok, `Static bundle exceeds 25 MiB: ${previewPackage.max_file}`);

  const resultsJson = JSON.parse(await readFile(join(cleanCopy, 'data/illuminance_results.json'), 'utf8'));
  const server = await serve(cleanCopy);
  const subpathServer = await serve(cleanCopy, '/lw-daylight-001');
  let browser;
  const negativeResults = {};

  try {
    browser = await chromium.launch({ channel: 'chromium', headless: true });

    // --- 1. Desktop (1360x820): Architectural, Engineering, Scientific + Subpath ---
    const context = await browser.newContext({ viewport: { width: 1360, height: 820 } });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto(server.url, { waitUntil: 'networkidle' });
    demand((await waitReady(page)) === 'true', `Viewer failed to initialize cleanly: ${errors.join('; ')}`);
    await page.waitForTimeout(350);

    const archInfo = await page.evaluate(() => ({
      state: window.__lwDaylight.getState(),
      mount: window.__lwDaylight.getWindowMountPosition(),
      integrity: document.getElementById('integrity-badge').textContent.trim(),
      visibleCount: window.__lwDaylight.getVisibleCadParts().length,
    }));
    demand(archInfo.state.cadPartCount === 51, `Expected 51 CAD parts, got ${archInfo.state.cadPartCount}`);
    demand(archInfo.visibleCount === 51, `Expected 51 visible parts in nominal_025, got ${archInfo.visibleCount}`);
    demand(
      Math.abs(archInfo.mount[0] + 0.6) < 1e-6 &&
        Math.abs(archInfo.mount[1] - 0.6) < 1e-6 &&
        Math.abs(archInfo.mount[2]) < 1e-6,
      `Unexpected GLB mount position: ${JSON.stringify(archInfo.mount)}`,
    );
    demand(archInfo.integrity === 'SHA-256 Verified', `Unexpected integrity badge: ${archInfo.integrity}`);
    await page.screenshot({ path: join(evidence, 'desktop-architectural.png') });

    // Switch to Engineering mode + 60 deg pose
    await page.click('#tab-engineering');
    await page.click('[data-state="pose_060"]');
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(evidence, 'desktop-engineering.png') });

    // Negative test 1: Unmatched Engineering free angle (37 deg) must disable scientific data (no interpolation)
    await page.evaluate(() => window.__lwDaylight.setFreeAngle(37));
    await page.waitForTimeout(150);
    const unmatchedCheck = await page.evaluate(() => ({
      matched: document.getElementById('app').dataset.matched,
      bannerHidden: document.getElementById('unmatched-banner').hidden,
      meanText: document.getElementById('metric-mean').textContent.trim(),
    }));
    demand(
      unmatchedCheck.matched === 'false' && !unmatchedCheck.bannerHidden && unmatchedCheck.meanText === 'Unavailable',
      `Unmatched free-angle lockout failed: ${JSON.stringify(unmatchedCheck)}`,
    );
    negativeResults.unmatched_free_angle_lockout = { passed: true, observed: unmatchedCheck };

    // Switch to Scientific mode (Equinox, 25 deg) and verify exact telemetry parity
    await page.click('#tab-scientific');
    await page.click('[data-state="nominal_025"]');
    await page.waitForTimeout(350);
    const sciEq25 = await page.evaluate(() => ({
      mean: document.getElementById('metric-mean').textContent.trim(),
      median: document.getElementById('metric-median').textContent.trim(),
      gt300: document.getElementById('metric-gt300').textContent.trim(),
      legendHidden: document.getElementById('lux-legend').hidden,
    }));
    const expEq25 = resultsJson.sky_cases.la_equinox_noon_pst.states.nominal_025.standard_total.summary;
    demand(
      sciEq25.mean === `${Math.round(expEq25.mean_lux).toLocaleString('en-US')} lux` &&
        sciEq25.median === `${Math.round(expEq25.median_lux).toLocaleString('en-US')} lux` &&
        !sciEq25.legendHidden,
      `Scientific metrics mismatch: ${JSON.stringify(sciEq25)} vs ${JSON.stringify(expEq25)}`,
    );
    await page.screenshot({ path: join(evidence, 'desktop-scientific.png') });

    // Verify exact slats_removed geometry parity: ONLY 13 shade.slat_rotor_* hidden -> 38 parts remain visible (35 opaque + 3 glass)
    await page.click('[data-state="slats_removed"]');
    await page.waitForTimeout(200);
    const slatsRemovedParts = await page.evaluate(() => window.__lwDaylight.getVisibleCadParts());
    demand(
      slatsRemovedParts.length === 38 &&
        slatsRemovedParts.every((id) => !id.startsWith('shade.slat_rotor_')) &&
        slatsRemovedParts.includes('shade.coupler') &&
        slatsRemovedParts.includes('window.frame'),
      `slats_removed geometry parity failed: visible=${slatsRemovedParts.length}`,
    );

    // Switch to Winter Noon + 25 deg + Direct-Only layer toggle check
    await page.click('[data-sky="la_winter_noon_pst"]');
    await page.click('[data-state="nominal_025"]');
    await page.click('[data-layer="direct_only"]');
    await page.waitForTimeout(250);
    const winterDirectMean = await page.evaluate(() => document.getElementById('metric-mean').textContent.trim());
    const expWinDir = resultsJson.sky_cases.la_winter_noon_pst.states.nominal_025.direct_only.summary;
    demand(
      winterDirectMean === `${Math.round(expWinDir.mean_lux).toLocaleString('en-US')} lux`,
      `Winter direct-only mean mismatch: ${winterDirectMean}`,
    );
    await page.click('[data-layer="standard_total"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(evidence, 'desktop-scientific-winter.png') });

    // Subpath mount check (/lw-daylight-001/)
    await page.goto(subpathServer.url, { waitUntil: 'networkidle' });
    demand((await waitReady(page)) === 'true', 'Subpath /lw-daylight-001/ mount failed');
    demand(errors.length === 0, `Desktop errors: ${errors.join('; ')}`);
    await context.close();

    // --- 2. Mobile Emulation (390x844) ---
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mobPage = await mobCtx.newPage();
    const mobErrors = [];
    mobPage.on('console', (m) => { if (m.type() === 'error') mobErrors.push(m.text()); });
    mobPage.on('pageerror', (e) => mobErrors.push(e.message));
    await mobPage.goto(server.url, { waitUntil: 'networkidle' });
    demand((await waitReady(mobPage)) === 'true', `Mobile init failed: ${mobErrors.join('; ')}`);
    await mobPage.waitForTimeout(300);
    const overflow = await mobPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    demand(overflow <= 2, `Mobile horizontal overflow detected: ${overflow}px`);
    demand(mobErrors.length === 0, `Mobile errors: ${mobErrors.join('; ')}`);
    await mobPage.screenshot({ path: join(evidence, 'mobile-emulation.png') });
    await mobCtx.close();

    // --- 3. Negative Test: Invalid URL State Selection (?state=pose_090) ---
    const negCtx1 = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const negPage1 = await negCtx1.newPage();
    await negPage1.goto(`${server.url}?state=pose_090`, { waitUntil: 'networkidle' });
    const neg1Ready = await waitReady(negPage1);
    const neg1Msg = await negPage1.evaluate(() => ({
      bannerHidden: document.getElementById('error-banner').hidden,
      msg: document.getElementById('error-message').textContent,
    }));
    demand(neg1Ready === 'error' && !neg1Msg.bannerHidden, `Invalid URL state not rejected: ${JSON.stringify(neg1Msg)}`);
    negativeResults.invalid_url_selection = { passed: true, observed: neg1Msg };
    await negCtx1.close();

    // --- 4. Negative Test: Missing Asset (404 on data/illuminance_results.json) ---
    const missingCopy = await mkdtemp(join(tmpdir(), 'lw-daylight-001-missing-'));
    await cp(cleanCopy, missingCopy, { recursive: true });
    await rm(join(missingCopy, 'data/illuminance_results.json'));
    const missingServer = await serve(missingCopy);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
      const p = await ctx.newPage();
      await p.goto(missingServer.url, { waitUntil: 'networkidle' });
      const rdy = await waitReady(p);
      const info = await p.evaluate(() => ({
        bannerHidden: document.getElementById('error-banner').hidden,
        msg: document.getElementById('error-message').textContent,
      }));
      demand(rdy === 'error' && !info.bannerHidden && info.msg.includes('404'), `Missing asset not rejected: ${JSON.stringify(info)}`);
      negativeResults.missing_asset_404 = { passed: true, observed: info };
      await ctx.close();
    } finally {
      missingServer.close();
      await rm(missingCopy, { recursive: true, force: true });
    }

    // --- 5. Negative Test: Stale / Tampered Dataset Hash Mismatch ---
    const staleCopy = await mkdtemp(join(tmpdir(), 'lw-daylight-001-stale-'));
    await cp(cleanCopy, staleCopy, { recursive: true });
    const origManifest = await readFile(join(staleCopy, 'data/manifest.json'), 'utf8');
    await writeFile(join(staleCopy, 'data/manifest.json'), origManifest.replace('lw-daylight-001-', 'lw-daylight-999-'));
    const staleServer = await serve(staleCopy);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
      const p = await ctx.newPage();
      await p.goto(staleServer.url, { waitUntil: 'networkidle' });
      const rdy = await waitReady(p);
      const info = await p.evaluate(() => ({
        bannerHidden: document.getElementById('error-banner').hidden,
        msg: document.getElementById('error-message').textContent,
      }));
      demand(rdy === 'error' && !info.bannerHidden && /stale|tampered/i.test(info.msg), `Stale manifest not rejected: ${JSON.stringify(info)}`);
      negativeResults.stale_manifest_hash = { passed: true, observed: info };
      await ctx.close();
    } finally {
      staleServer.close();
      await rm(staleCopy, { recursive: true, force: true });
    }

    const report = {
      id: 'LW-DAYLIGHT-001',
      passed: true,
      desktop_console_errors: 0,
      mobile_console_errors: 0,
      mobile_overflow_px: overflow,
      cad_parts_loaded: 51,
      slats_removed_visible_parts: 38,
      subpath_mount_verified: true,
      preview_package: previewPackage,
      screenshots: [
        'desktop-architectural.png',
        'desktop-engineering.png',
        'desktop-scientific.png',
        'desktop-scientific-winter.png',
        'mobile-emulation.png',
      ],
      negative_tests: negativeResults,
    };
    await writeFile(join(evidence, 'browser.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (browser) await browser.close();
    server.close();
    subpathServer.close();
    await rm(cleanCopy, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const distArg = process.argv[2] || join(here, 'dist');
  const evArg = process.argv[3] || join(here, 'evidence');
  browserQA(distArg, evArg).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
