// Page wiring: connection state, tabs, backup and restore.

import { ViaClient } from './client.js';
import { createWebHidTransport, isWebHidSupported } from './webhid-transport.js';
import { createDemoTransport } from './demo-transport.js';
import { mountLighting } from './ui/lighting.js';
import { mountKeys } from './ui/keys.js';
import { mountMacros } from './ui/macros.js';
import {
  applyRestore,
  backupFileName,
  diffEncoders,
  diffKeymap,
  hasUnsafeKeys,
  macroRestoreBytes,
  readBackup,
  restoreLighting,
  sameLighting,
  validateBackup,
} from './backup.js';

const $ = (id) => document.getElementById(id);
const els = {
  status: $('status'),
  connect: $('connect'),
  deviceLine: $('device-line'),
  welcome: $('welcome'),
  welcomeTitle: $('welcome-title'),
  unsupported: $('unsupported'),
  panels: { lighting: $('panel-lighting'), keys: $('panel-keys'), macros: $('panel-macros') },
  tabs: $('tabs'),
  backupActions: $('backup-actions'),
  backup: $('backup'),
  restore: $('restore'),
  restoreFile: $('restore-file'),
  dialog: $('restore-dialog'),
  dialogText: $('restore-text'),
  dialogNote: $('restore-note'),
  dialogCancel: $('restore-cancel'),
  dialogGo: $('restore-go'),
  toast: $('toast'),
};

const demo = new URLSearchParams(location.search).has('demo');
const DEVICE_NAME = 'ZUOYA GMK67 V2';

// { client, transport, info, lighting, keys, macros, atConnect, backedUp }
let session = null;
let macroDraft = null; // Unsaved macros, kept when the keyboard is unplugged.
let activeTab = 'lighting';
let connecting = false;
let toastTimer;

function toast(message, kind = 'info') {
  els.toast.textContent = message;
  els.toast.dataset.kind = kind;
  els.toast.dataset.show = 'true';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.dataset.show = 'false'), 4500);
}

/** state: 'unsupported' | 'idle' | 'connecting' | 'connected' | 'lost' */
function render(state) {
  const connected = state === 'connected';
  const labels = {
    unsupported: 'Browser not supported',
    idle: 'Not connected',
    connecting: 'Connecting…',
    connected: demo ? 'Demo keyboard' : 'Connected',
    lost: 'Disconnected',
  };
  els.status.textContent = labels[state];
  els.status.dataset.state = state;

  els.connect.hidden = connected || state === 'unsupported';
  els.connect.disabled = state === 'connecting';
  els.connect.textContent = state === 'lost' ? 'Reconnect keyboard' : 'Connect keyboard';

  els.unsupported.hidden = state !== 'unsupported';
  els.welcome.hidden = connected || state === 'unsupported';
  els.welcomeTitle.textContent =
    state === 'lost' ? 'Keyboard disconnected' : 'Connect your keyboard to start';
  els.tabs.hidden = !connected;
  els.backupActions.hidden = !connected;
  renderTab(connected);
  if (!connected) els.deviceLine.textContent = DEVICE_NAME;
}

function renderTab(connected) {
  for (const [name, panel] of Object.entries(els.panels)) {
    panel.hidden = !connected || name !== activeTab;
  }
  for (const tab of els.tabs.querySelectorAll('[data-tab]')) {
    if (tab.dataset.tab === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
}

function friendly(err) {
  const text = String(err?.message ?? err);
  if (err?.name === 'NotAllowedError' || /failed to open/i.test(text)) {
    return 'Could not open the keyboard. Close other keyboard apps (such as VIA), then try again.';
  }
  if (/timed out/i.test(text)) {
    return 'The keyboard did not answer. Unplug it, plug it back in, then try again.';
  }
  return text;
}

async function connect({ prompt }) {
  if (session || connecting) return;
  connecting = true;
  render('connecting');
  let transport = null;
  try {
    transport = demo ? createDemoTransport() : await createWebHidTransport({ prompt });
    if (!transport) {
      render('idle');
      return;
    }
    const client = new ViaClient(transport);
    const info = await client.getInfo();
    // A copy of everything as it was before this page changed anything.
    const atConnect = await readBackup(client, info);
    const next = { client, transport, info, atConnect, backedUp: false };
    next.options = {
      toast,
      onLost: () => drop('lost'),
      beforeStore: () => backUpOnce(next),
    };
    next.lighting = await mountLighting(els.panels.lighting, client, next.options);
    next.keys = mountKeys(els.panels.keys, client, {
      ...next.options,
      keymap: atConnect.keymap,
      encoders: atConnect.encoders,
      macroCount: info.macroCount,
    });
    next.macros = mountMacros(els.panels.macros, client, {
      ...next.options,
      macroBuffer: atConnect.macroBuffer,
      info,
      draft: macroDraft,
      onSaved: (macros) => next.keys.updateMacros(macros),
      onAssign: (n) => {
        next.keys.carryMacro(n);
        activeTab = 'keys';
        renderTab(true);
      },
    });
    macroDraft = null;
    session = next;
    els.deviceLine.textContent = `${DEVICE_NAME} · ${info.layers} layers · ${info.macroCount} macro slots`;
    render('connected');
  } catch (err) {
    await transport?.close().catch(() => {});
    render('idle');
    // A background reconnect that fails stays quiet; a click gets an answer.
    if (prompt) toast(friendly(err), 'error');
  } finally {
    connecting = false;
  }
}

function drop(state) {
  if (!session) return;
  const old = session;
  session = null;
  render(state); // First, so the page says so whatever happens below.
  old.lighting.destroy();
  old.keys.destroy();
  macroDraft = old.macros.draft();
  old.macros.destroy();
  if (els.dialog.open) els.dialog.close();
  old.client.close().catch(() => {});
}

// --- Backup and restore ---

function download(backup) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName(new Date(backup.createdAt));
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Before the first stored change, save a file of how the keyboard was at connect. */
function backUpOnce(s) {
  if (s.backedUp) return;
  download(s.atConnect);
  s.backedUp = true;
}

/** Run `work` with the backup buttons off; report trouble in plain words. */
async function withSession(work) {
  const s = session;
  if (!s) return;
  els.backup.disabled = els.restore.disabled = true;
  try {
    await work(s);
  } catch (err) {
    if (session === s) toast(friendly(err), 'error');
  } finally {
    els.backup.disabled = els.restore.disabled = false;
  }
}

els.backup.addEventListener('click', () =>
  withSession(async (s) => {
    download(await readBackup(s.client, s.info));
    toast('Backup saved to your downloads folder.', 'ok');
  }),
);

els.restore.addEventListener('click', () => els.restoreFile.click());

let pendingRestore = null; // { s, backup, changes }
let restoring = false;

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

els.restoreFile.addEventListener('change', () => {
  const file = els.restoreFile.files[0];
  els.restoreFile.value = ''; // So picking the same file again still counts.
  if (!file) return;
  withSession(async (s) => {
    let backup = null;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      // Not JSON: validateBackup explains it.
    }
    const check = validateBackup(backup, s.info);
    if (!check.ok) {
      toast(check.reason, 'error');
      return;
    }
    const now = await readBackup(s.client, s.info);
    if (session !== s) return;
    const changes = {
      keys: diffKeymap(now.keymap, backup.keymap),
      knob: diffEncoders(now.encoders, backup.encoders),
      macros: macroRestoreBytes(now.macroBuffer, backup.macroBuffer),
      lighting: Boolean(backup.lighting) && !sameLighting(now.lighting, backup.lighting),
    };
    if (hasUnsafeKeys(changes)) {
      toast('This backup holds a key that can erase or restart the keyboard. Nothing was changed.', 'error');
      return;
    }
    const parts = [];
    if (changes.keys.length) parts.push(count(changes.keys.length, 'key'));
    if (changes.knob.length) parts.push(count(changes.knob.length, 'knob action'));
    if (changes.macros) parts.push('the macros');
    if (changes.lighting) parts.push('the lighting');
    if (!parts.length) {
      toast('The keyboard already matches this backup.');
      return;
    }
    pendingRestore = { s, backup, changes };
    els.dialogText.textContent = `This will change ${parts.join(', ')} on your keyboard.`;
    const made = new Date(backup.createdAt);
    const when = Number.isNaN(made.getTime()) ? '' : `Backup made ${made.toLocaleString()}.`;
    const lost = changes.macros && s.macros.draft() ? 'Your unsaved macro changes will be lost.' : '';
    els.dialogNote.textContent = [when, lost].filter(Boolean).join(' ');
    els.dialog.showModal();
  });
});

els.dialogCancel.addEventListener('click', () => els.dialog.close());
els.dialog.addEventListener('cancel', (e) => restoring && e.preventDefault());
els.dialog.addEventListener('close', () => (pendingRestore = null));

els.dialogGo.addEventListener('click', () => {
  if (!pendingRestore || restoring) return;
  const { s, backup, changes } = pendingRestore;
  restoring = true;
  els.dialogGo.disabled = els.dialogCancel.disabled = true;
  withSession(async () => {
    let failure = null;
    try {
      backUpOnce(s);
      if (changes.macros) await s.client.writeMacroBuffer(changes.macros);
      await applyRestore(s.client, changes, (done, total) => {
        els.dialogNote.textContent = `Writing ${done} of ${total}…`;
      });
      if (changes.lighting) await restoreLighting(s.client, backup.lighting);
    } catch (err) {
      failure = err;
    }
    if (session !== s) return;
    // Show what the keyboard really holds now, whether or not all of it worked.
    const now = await readBackup(s.client, s.info);
    if (session !== s) return;
    s.keys.update(now.keymap, now.encoders);
    if (changes.macros) s.macros.update(now.macroBuffer);
    if (changes.lighting) {
      s.lighting.destroy();
      s.lighting = await mountLighting(els.panels.lighting, s.client, s.options);
    }
    if (failure) throw failure;
    toast('Backup restored.', 'ok');
  }).finally(() => {
    restoring = false;
    els.dialogGo.disabled = els.dialogCancel.disabled = false;
    if (els.dialog.open) els.dialog.close();
  });
});

els.tabs.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (!tab || !session) return;
  activeTab = tab.dataset.tab;
  renderTab(true);
});

// Unsaved macros exist only in this page, so ask before it is closed.
window.addEventListener('beforeunload', (e) => {
  if (session ? session.macros.draft() : macroDraft) e.preventDefault();
});

els.connect.addEventListener('click', () => connect({ prompt: true }));

if (!demo && !isWebHidSupported()) {
  $('page-address').textContent = location.origin;
  render('unsupported');
} else {
  render('idle');
  if (!demo) {
    navigator.hid.addEventListener('disconnect', (e) => {
      if (session?.transport.device === e.device) drop('lost');
    });
    navigator.hid.addEventListener('connect', () => connect({ prompt: false }));
  }
  // Reconnect without asking when the browser already has permission.
  connect({ prompt: false });
}
