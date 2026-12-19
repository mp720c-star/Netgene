import { mountScannerUi } from './scanner-ui.js';
import { PROTOCOL_V3_META } from './obd-protocol-v3-frame-aware.js';
import { ATDD_BUILD } from './build-info.js';
import { loadSavedVehicles } from './vehicles.js';

const state = {
  mode: 'home',
  integrityOk: true
};

const el = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setMode(mode, options = {}) {
  const next = mode || 'home';
  const autoStart = options.autoStart === true || options.autoStart === '1';
  const changed = state.mode !== next;
  state.mode = next;
  if (typeof location !== 'undefined') {
    const desired = autoStart && next === 'obd2' ? 'obd2-connect' : next === 'obd2' ? 'obd2' : next;
    if (location.hash.replace('#', '') !== desired) {
      location.hash = desired;
    }
  }
  document.querySelectorAll('[data-mode-panel]').forEach((panel) => {
    const name = panel.getAttribute('data-mode-panel');
    panel.hidden = name !== next;
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    const nav = btn.getAttribute('data-nav');
    btn.classList.toggle('active', nav === next);
  });
  if (next === 'status' && (changed || options.force)) renderStatus();
  if (next === 'obd2' && (changed || autoStart || options.force)) {
    renderObd2Gate({ autoStart });
  }
  if (next === 'home' && (changed || options.force)) {
    renderVehicles('vehiclesHome');
  }
}

function renderStatus() {
  el('statusBody').innerHTML = `
    <dl class="status-grid">
      <dt>Product scope</dt><dd>Automotive / light-truck OBD-II diagnostics only</dd>
      <dt>CDI Genius</dt><dd>SEPARATED — archived under <code>atdd/archive/cdi-genius/</code> (not deleted, not shipped)</dd>
      <dt>Motorcycle / ATV pinouts</dt><dd>NOT SHIPPED in active Dummy Diagnostics</dd>
      <dt>DUMMY DIAGNOSTICS OBD2 path</dt><dd>Connect Scanner + main app Diagnose / Listen / Look / Code</dd>
      <dt>Unified branch</dt><dd><code>${escapeHtml(ATDD_BUILD.branch)}</code></dd>
      <dt>iPhone build number</dt><dd><code>${escapeHtml(ATDD_BUILD.number)}</code></dd>
      <dt>Xcode / IPA</dt><dd>${escapeHtml(ATDD_BUILD.xcodeBuild)} — ${escapeHtml(ATDD_BUILD.iphoneInstallBlocked)}</dd>
      <dt>Home Screen icon opens</dt><dd>${escapeHtml(ATDD_BUILD.homeScreenOpens)}</dd>
      <dt>Physical FIXD connect</dt><dd>NOT VERIFIED on a physical iPhone in this run</dd>
      <dt>Physical truck diagnostic</dt><dd>NOT VERIFIED on a physical truck in this run</dd>
    </dl>
  `;
}

function renderVehicles(targetId) {
  const root = el(targetId);
  if (!root) return;
  const vehicles = loadSavedVehicles();
  if (!vehicles.length) {
    root.innerHTML = `<p class="note">No saved vehicles in this Home Screen app yet. Existing DUMMY DIAGNOSTICS vehicle keys (if any) are preserved and will appear here when present.</p>`;
    return;
  }
  root.innerHTML = `<ul class="facts">${vehicles
    .map((v) => {
      const title = escapeHtml(v.name || [v.year, v.make, v.model].filter(Boolean).join(' ') || 'Vehicle');
      const vin = v.vin ? ` · VIN ${escapeHtml(v.vin)}` : '';
      return `<li>${title}${vin}</li>`;
    })
    .join('')}</ul>`;
}

function renderObd2Gate(options = {}) {
  renderVehicles('vehiclesObd');
  el('obd2Body').innerHTML = `
    <p><strong>Connect Scanner</strong> talks to your real FIXD when Bluetooth is available. A failed connect does not invent codes.</p>
    <p><strong>FIXD protocol claim:</strong> <code>UNVERIFIED</code> until a live Mode 03 (or vendor) round-trip is recorded on a physical truck. Parser v3 (<code>${PROTOCOL_V3_META.version}</code>) runs after connect.</p>
    <div id="scannerMount"></div>
  `;
  mountScannerUi(el('scannerMount'), { autoStart: options.autoStart === true });
}

function parseHashMode() {
  const raw = (location.hash || '#home').replace('#', '') || 'home';
  if (raw === 'obd2-connect') return { mode: 'obd2', autoStart: true };
  if (raw === 'cdi') return { mode: 'obd2', autoStart: false }; // legacy hash → scanner
  if (['home', 'obd2', 'status'].includes(raw)) return { mode: raw, autoStart: false };
  return { mode: 'home', autoStart: false };
}

function wireNavigation() {
  if (document.body.dataset.navWired === '1') return;
  document.body.dataset.navWired = '1';
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-nav]');
    if (!btn) return;
    event.preventDefault();
    const mode = btn.getAttribute('data-nav');
    const autoStart = btn.id === 'homeConnectScanner' || btn.getAttribute('data-autostart') === '1';
    setMode(mode, { autoStart: autoStart && mode === 'obd2' });
  });
  window.addEventListener('hashchange', () => {
    const { mode, autoStart } = parseHashMode();
    if (mode !== state.mode) setMode(mode, { autoStart });
  });
}

async function boot() {
  wireNavigation();

  for (const id of ['buildStamp', 'buildStampFoot']) {
    const node = el(id);
    if (node) node.textContent = ATDD_BUILD.number || '…';
  }
  const integrity = el('integrityBadge');
  if (integrity) integrity.textContent = 'CDI archived';
  const profile = el('profileBadge');
  if (profile) profile.textContent = 'Automotive scope';

  const { mode, autoStart } = parseHashMode();
  setMode(mode, { autoStart, force: true });
}

boot().catch((err) => {
  const box = el('bootError');
  if (box) {
    box.hidden = false;
    box.textContent = String(err && err.message ? err.message : err);
  }
  console.error(err);
});
