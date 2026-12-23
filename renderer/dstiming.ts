// DS timing transport: the link every DS device of the hall listens to (devicekinds: halldevices.ts). No serial commands or hardware power control.
const DsTimingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  'use strict';
  const Protocol = typeof module !== 'undefined' ? require!('./dsprotocol') : root.DsProtocol;
  // (2.7.1) the DS-030, DS-200b and DS-300 RC race too
  const LANES: Record<string, number> = { ds030: 4, ds200: 2, ds200b: 2, ds300: 8, ds300rc: 8 };
  const supported = (model?: string) => !!model && Object.prototype.hasOwnProperty.call(LANES, model);
  const lanes = (model: string) => (supported(model) ? LANES[model] : 0);
  function createLink(options: { now?: () => number; onError?: (error: unknown) => void } = {}) {
    const now = options.now || (() => performance.now()),
      events = new Set<(value: unknown) => void>(),
      statuses = new Set<(value: unknown) => void>();
    let parser: { rejectedCandidates: number; reset(): void; push(bytes: unknown): any[] } | null = null; // any: a decoded DS event
    const link: any = { connected: false, model: '', packets: 0, rejected: 0 }; // any: the link: its methods are added to it one by one below, as on the other hardware links
    const report = options.onError || ((error: unknown) => console.error('DS observer failed:', error));
    const notify = (set: Set<(value: unknown) => void>, value?: unknown) => {
      for (const f of set) {
        try {
          f(value);
        } catch (error) {
          try {
            report(error);
          } catch (_) {
            /* Reporting cannot block hardware cleanup. */
          }
        }
      }
    };
    link.on = (f: (value: unknown) => void) => {
      events.add(f);
      return () => events.delete(f);
    };
    link.onStatus = (f: (value: unknown) => void) => {
      statuses.add(f);
      return () => statuses.delete(f);
    };
    link.setConnected = (on: boolean, model = link.model) => {
      link.model = model;
      link.connected = !!on && supported(model);
      parser = link.connected ? Protocol.streamFor(model) : null;
      link.packets = 0;
      link.rejected = 0;
      notify(statuses, link.connected);
    };
    link.feed = (bytes: Uint8Array | number[]) => {
      if (!parser) return [];
      const at = now(),
        decoded = parser.push(bytes);
      link.rejected = parser.rejectedCandidates;
      for (const e of decoded) {
        link.packets++;
        notify(events, { ...e, at });
      }
      return decoded;
    };
    return link;
  }
  const api = { supported, lanes, createLink, link: createLink() };
  root.DsTiming = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DsTiming: typeof DsTimingLib;
