// WebHID transport: lets the page talk to the keyboard from Chrome or Edge.

export const DEVICE_FILTER = Object.freeze({
  vendorId: 0x36b0,
  productId: 0x3068,
  usagePage: 0xff60,
  usage: 0x61,
});

export const isWebHidSupported = () => typeof navigator !== 'undefined' && 'hid' in navigator;

/** The keyboard shows up as several devices; only one accepts editor commands. */
function isEditorInterface(device) {
  return (
    device.vendorId === DEVICE_FILTER.vendorId &&
    device.productId === DEVICE_FILTER.productId &&
    device.collections.some(
      (c) => c.usagePage === DEVICE_FILTER.usagePage && c.usage === DEVICE_FILTER.usage,
    )
  );
}

/**
 * Open the keyboard. Reuses a keyboard the browser already has permission
 * for; otherwise, when `prompt` is true, shows the browser's device chooser
 * (which must be triggered by a click). Resolves null when no keyboard was
 * chosen or none is available.
 */
export async function createWebHidTransport({ prompt = true } = {}) {
  if (!isWebHidSupported()) {
    throw new Error('This browser cannot talk to keyboards. Open this page in Chrome or Edge.');
  }

  let device = (await navigator.hid.getDevices()).find(isEditorInterface);
  if (!device && prompt) {
    const picked = await navigator.hid.requestDevice({ filters: [DEVICE_FILTER] });
    device = picked.find(isEditorInterface);
  }
  if (!device) return null;
  if (!device.opened) await device.open();

  let listener = null;
  return {
    device,
    async send(bytes) {
      await device.sendReport(0, bytes);
    },
    onReport(cb) {
      listener = (e) => cb(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
      device.addEventListener('inputreport', listener);
    },
    async close() {
      if (listener) device.removeEventListener('inputreport', listener);
      listener = null;
      if (device.opened) await device.close();
    },
  };
}
