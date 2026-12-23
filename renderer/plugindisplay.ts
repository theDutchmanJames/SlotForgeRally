// What a plugin draws in a rally (display API 2, what it is given: rallyplugins.ts). Data only: this module never evaluates plugin HTML, CSS or JS.
const PluginDisplayLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const fail = (m: string) => {
      throw Error(m);
    },
    obj = (v: any) => v && typeof v === 'object' && !Array.isArray(v); // any: anything a plugin sent: only a plain object passes
  const check: (v: boolean, m: string) => asserts v = (v: boolean, m: string) => {
    if (!v) fail(m);
  };
  const keys = (v: any, allowed: string[]) => {
    // any: anything a plugin sent, checked to be a plain object before its keys are read
    check(obj(v), 'Expected an object.');
    check(
      Object.keys(v).every(k => allowed.includes(k)),
      'Unsupported display field.'
    );
  };
  const text = (v: unknown, max = 200) => {
    check(typeof v === 'string' && v.length <= max && !/[\x00-\x08\x0b-\x1f]/.test(v), 'Invalid display text.');
    return v;
  };
  const id = (v: unknown) => {
    check(
      typeof v === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(v) && !['constructor', 'prototype', '__proto__'].includes(v),
      'Invalid contribution ID.'
    );
    return v;
  };
  const num = (v: any, min: number, max: number): number => {
    // any: anything a plugin sent, checked to be a finite number in range
    check(Number.isFinite(v) && v >= min && v <= max, 'Display number outside range.');
    return v;
  };
  function fields(raw: any[] = []): SF.PluginField[] {
    // any: a plugin's input fields (untrusted), checked one by one
    check(Array.isArray(raw) && raw.length <= 12, 'Too many input fields.');
    const seen = new Set();
    return raw.map((f: any) => {
      // any: a plugin's input field (untrusted), checked key by key
      keys(f, ['id', 'label', 'type', 'default', 'min', 'max', 'choices']);
      const n: SF.PluginField = { id: id(f.id), label: text(f.label, 80), type: f.type };
      check(n.label.trim().length > 0, 'Input label is empty.');
      check(!seen.has(n.id), 'Duplicate input ID.');
      seen.add(n.id);
      check(['text', 'number', 'boolean', 'select'].includes(n.type), 'Unsupported input type.');
      if (n.type === 'number') {
        n.min = num(f.min, -1e9, 1e9);
        n.max = num(f.max, n.min, 1e9);
      }
      if (n.type === 'select') {
        check(Array.isArray(f.choices) && f.choices.length > 0 && f.choices.length <= 24, 'Invalid input choices.');
        n.choices = f.choices.map((v: unknown) => text(v, 100));
        check(new Set(n.choices).size === n.choices!.length, 'Duplicate choices.');
      }
      n.default = value(n, f.default);
      return n;
    });
  }
  function value(f: SF.PluginField, v: unknown) {
    if (f.type === 'text') return text(v, 200);
    if (f.type === 'number') return num(v, f.min!, f.max!);
    if (f.type === 'boolean') {
      check(typeof v === 'boolean', 'Expected on or off.');
      return v;
    }
    check(f.choices!.includes(v as string), 'Unknown choice.');
    return v;
  }
  function inputs(schema: SF.PluginField[], raw: Record<string, unknown> = {}) {
    keys(
      raw,
      schema.map(f => f.id)
    );
    return Object.fromEntries(schema.map(f => [f.id, value(f, raw[f.id] === undefined ? f.default : raw[f.id])]));
  }
  function descriptor(raw: any) {
    // any: a plugin's descriptor (untrusted), checked key by key
    keys(raw, ['api', 'widgets', 'pages', 'tools']);
    check(raw.api === 2, 'Unsupported display API.');
    const result = { api: raw.api },
      scopes = ['stage', 'rally'];
    for (const kind of ['widgets', 'pages', 'tools']) {
      const list = raw[kind] || [];
      check(Array.isArray(list) && list.length <= 12, 'Too many contributions.');
      const seen = new Set();
      (result as Record<string, unknown>)[kind] = list.map((d: any) => {
        // any: a contribution of the plugin (untrusted), checked key by key
        keys(d, kind === 'widgets' ? ['id', 'label', 'description', 'scope', 'settings'] : ['id', 'label', 'description', 'settings']);
        const n: SF.PluginContribution = {
          id: id(d.id),
          label: text(d.label, 80),
          description: text(d.description || '', 500),
          settings: fields(d.settings)
        };
        check(n.label.trim().length > 0, 'Contribution label is empty.');
        check(!seen.has(n.id), 'Duplicate contribution ID.');
        seen.add(n.id);
        if (kind === 'widgets') {
          check(scopes.includes(d.scope), `Choose ${scopes.join(' or ')} widget scope.`);
          n.scope = d.scope;
        }
        return n;
      });
    }
    return result;
  }
  const tones = ['normal', 'muted', 'green', 'amber', 'red', 'blue', 'purple', 'lane'];
  function view(raw: unknown) {
    let count = 0;
    function visit(n: any, depth: number): SF.PluginViewBlock {
      // any: a block of a plugin's view (untrusted), checked key by key
      check(++count <= 64 && depth <= 6, 'Display is too complex.');
      keys(n, ['kind', 'text', 'label', 'value', 'min', 'max', 'tone', 'children', 'points']);
      check(['text', 'metric', 'bar', 'row', 'column', 'line'].includes(n.kind), 'Unknown display block.');
      const o: SF.PluginViewBlock = { kind: n.kind };
      if (n.tone !== undefined) {
        check(tones.includes(n.tone), 'Unknown display tone.');
        o.tone = n.tone;
      }
      if (['text', 'metric'].includes(n.kind)) o.text = text(n.text, 500);
      if (n.label !== undefined) o.label = text(n.label, 120);
      if (n.kind === 'bar') {
        o.min = num(n.min ?? 0, -1e9, 1e9);
        o.max = num(n.max ?? 100, -1e9, 1e9);
        check(o.max > o.min, 'A bar needs a positive range.');
        o.value = num(n.value, o.min, o.max);
      }
      if (n.kind === 'line') {
        check(Array.isArray(n.points) && n.points.length >= 2 && n.points.length <= 120, 'A line needs 2–120 points.');
        o.points = n.points.map((p: unknown) => num(p, -1e9, 1e9));
      }
      if (['row', 'column'].includes(n.kind)) {
        check(Array.isArray(n.children) && n.children.length > 0 && n.children.length <= 16, 'Invalid display children.');
        o.children = n.children.map((x: unknown) => visit(x, depth + 1));
      }
      return o;
    }
    const result = visit(raw, 0);
    check(JSON.stringify(result).length <= 16000, 'Display is too large.');
    return result;
  }
  const esc = (s?: string | number | null) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  function html(raw: unknown) {
    const draw = (n: SF.PluginViewBlock): string => {
      const label = n.label ? `<small>${esc(n.label)}</small>` : '',
        cls = `pd-block pd-${n.kind} pd-${n.tone || 'normal'}`;
      if (n.children) return `<div class="${cls}">${n.children.map(draw).join('')}</div>`;
      if (n.kind === 'bar')
        return `<div class="${cls}">${label}<div class="pd-track" role="meter" aria-label="${esc(n.label || 'Value')}" aria-valuemin="${n.min}" aria-valuemax="${n.max}" aria-valuenow="${n.value}"><i style="width:${(100 * (n.value! - n.min!)) / (n.max! - n.min!)}%"></i></div></div>`;
      if (n.kind === 'line') {
        const lo = Math.min(...n.points!),
          hi = Math.max(...n.points!),
          span = hi - lo || 1;
        return `<div class="${cls}">${label}<svg viewBox="0 0 300 80" role="img" aria-label="${esc(n.label || 'Trend')}"><polyline fill="none" stroke="currentColor" stroke-width="3" points="${n.points!.map((v: number, i: number) => `${3 + (i * 294) / (n.points!.length - 1)},${77 - ((v - lo) * 74) / span}`).join(' ')}"/></svg><small>${esc(lo)} – ${esc(hi)}</small></div>`;
      }
      return `<div class="${cls}">${label}<span>${esc(n.text)}</span></div>`;
    };
    return `<div class="plugin-view">${draw(view(raw))}</div>`;
  }
  const TYPES = new Set(['pluginlane', 'pluginrace']);
  // (stage: the stage it is drawn for; null: the whole rally)
  function request(w: SF.Widget, stage: number | null = null) {
    const source = String(w.opt?.pluginView || ''),
      split = source.lastIndexOf('/');
    if (split < 1) return null;
    const plugin = source.slice(0, split),
      item = source.slice(split + 1),
      settings = Object.fromEntries(
        Object.entries(w.opt || {})
          .filter(([k]) => k.startsWith('plugin_'))
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k.slice(7), v])
      );
    return { key: JSON.stringify([source, stage, settings]), plugin, item, stage, settings, kind: 'widgets' };
  }
  function content(w: SF.Widget, S: any, stage?: number | null) {
    // any: the widgets' drawing state (widgets.ts S: the race, its layout and the plugins' views), untyped in the widget files
    const req = request(w, stage ?? null);
    if (!req) return { html: html({ kind: 'text', text: 'Choose a plugin widget in Content settings.', tone: 'muted' }) };
    const entry = S.rally?.plugins?.[req.key] || root.PluginDisplayClient?.read(req, S);
    try {
      return {
        html: entry?.view
          ? html(entry.view).replace(
              'class="plugin-view"',
              `class="plugin-view" style="--pd-lane:${/^#[0-9a-f]{6}$/i.test(S.layout?.laneColors?.[w.lane!]?.bg || '') ? S.layout.laneColors[w.lane!].bg : 'currentColor'}"`
            )
          : html({
              kind: 'text',
              text: entry?.error || (S.rally && !entry ? 'Loading…' : 'Plugin unavailable — start it in App Settings → Plugins.'),
              tone: 'muted'
            })
      };
    } catch {
      return { html: html({ kind: 'text', text: 'Invalid plugin display', tone: 'red' }) };
    }
  }
  const api = { descriptor, fields, inputs, view, html, request, content, TYPES, esc };
  root.PluginDisplay = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PluginDisplay: typeof PluginDisplayLib;
