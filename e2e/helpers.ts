import type { Page } from '@playwright/test';

/**
 * Fake EP-2350 Web Serial port speaking the same REPL protocol as the real mic
 * (config.json read, slot polling, chunked writes). Commands are logged on window.__serialLog.
 */
export function installMockSerial() {
  const cfg = JSON.stringify({
    name: 'TING HARDWARE PACK',
    presets: [
      { pos: 0, name: 'HW DELAY', list: [{ effect: 'DELAY', time: 0.25, echo: 0.5 }, { effect: 'SAMPLE' }] },
      { pos: 1, name: 'HW REVERB', list: [{ effect: 'REVERB', time: 0.4 }, { effect: 'SAMPLE' }] },
      { pos: 2, name: 'HW DIST', list: [{ effect: 'DIST', amount: 12, mix: 0.5 }, { effect: 'SAMPLE' }] },
      { pos: 3, name: 'HW RING', list: [{ effect: 'RING', frequency: 220, mix: 0.8 }, { effect: 'SAMPLE' }] }
    ]
  });
  const w = window as unknown as { __serialLog: string[]; __diskFreeBlocks?: number };
  w.__serialLog = [];
  const makePort = () => {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    let rc: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({ start(c) { rc = c; } });
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        const text = dec.decode(chunk);
        w.__serialLog.push(text);
        if (text.includes('/fat/config.json') && text.includes('read()')) {
          rc.enqueue(enc.encode(`\r\n>>> ${text}__CFG_START__${cfg}__CFG_END__\r\n>>> `));
        } else if (text.includes('"__EP_" + "SLOT__:"')) {
          rc.enqueue(enc.encode(`\r\n>>> ${text}__EP_SLOT__:0:0\r\n>>> `));
        } else if (text.includes('"__DSK_" + "START__"')) {
          // Disk as os.statvfs/os.listdir report it; TE's readme.pdf still on it
          const disk = { b: 4096, t: 250, f: w.__diskFreeBlocks ?? 200, files: [['readme.pdf', 520000], ['config.json', 1400]] };
          rc.enqueue(enc.encode(`\r\n>>> ${text}__DSK_START__${JSON.stringify(disk)}__DSK_END__\r\n>>> `));
        } else if (text.includes('"__LD_" + "OK__:"')) {
          rc.enqueue(enc.encode(`\r\n>>> ${text}__LD_OK__:True\r\n>>> `));
        } else {
          rc.enqueue(enc.encode(`\r\n${text}>>> `));
        }
      }
    });
    return {
      readable,
      writable,
      getInfo: () => ({ usbVendorId: 0x2367, usbProductId: 0x0620 }),
      open: async () => {},
      close: async () => {}
    };
  };
  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: {
      requestPort: async () => makePort(),
      getPorts: async () => [],
      addEventListener() {},
      removeEventListener() {}
    }
  });
}

export const nav = (page: Page, tab: 'LIBRARY' | 'EDITOR' | 'SAMPLES' | 'HELP') =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: tab, exact: true }).click();
export const packCard = (page: Page, name: string | RegExp) =>
  page.getByTestId('library-view').locator('article').filter({ has: page.getByRole('heading', { name, exact: typeof name === 'string' }) });
export const openPack = async (page: Page, name: string | RegExp) => {
  await nav(page, 'LIBRARY');
  await packCard(page, name).getByRole('button', { name: 'View in editor' }).click();
};

export const serialLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __serialLog: string[] }).__serialLog);
