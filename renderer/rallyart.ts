// The badges of the classes and the pictures of the stages (SlotForge Rally), as the Database has them now: a class can have a short text or a small picture
// for its badge, a stage a picture or a map. A rally keeps only their ids; this looks them up for every page and screen, so an old rally shows them too.
//   RallyArt.mark(class)      the text or picture that takes the place of the dot in a class badge ('' : the dot stays)
//   RallyArt.stage(id)        the picture of a stage, made small ('' : none, then its drawing is shown)
//   RallyArt.art()            both, for the frame of the live screens (rallyframe.ts): the same object until something in it changes
//   RallyArt.load(), onChange(f)
const RallyArtLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Any = any; // records of the database, read field by field
  type Art = SF.RallyArt;
  const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); // prettier-ignore
  const PIC = /^(data:image\/|blob:)/i;
  const LOOK_MS = 5000;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 3) : '');
  const picture = (v: unknown) => (typeof v === 'string' && PIC.test(v) ? v : '');
  let now: Art = { classes: {}, stages: {} },
    said = JSON.stringify(now);
  const listeners = new Set<() => void>();

  /** what a class record says of its badge; nothing when it has only its colour */
  function badgeOf(c: Any): { text?: string; picture?: string } | null {
    const p = picture(c?.badgePicture),
      t = text(c?.badge);
    return p ? { picture: p } : t ? { text: t } : null;
  }
  /** the lists of the Database, put in place at once; false: nothing changed */
  function feed(classes: readonly Any[], stages: Record<string, string>): boolean {
    const next: Art = {
        classes: Object.fromEntries(classes.flatMap(c => (badgeOf(c) ? [[String(c.id), badgeOf(c)!]] : []))),
        stages: Object.fromEntries(Object.entries(stages).filter(([, p]) => picture(p)))
      },
      s = JSON.stringify(next);
    if (s === said) return false;
    now = next;
    said = s;
    for (const f of listeners) f();
    return true;
  }
  const markHtml = (b: { text?: string; picture?: string } | null | undefined) =>
    !b ? '' : b.picture ? `<img class="ra-m" src="${esc(b.picture)}" alt="">` : `<i class="ra-m">${esc(b.text)}</i>`;
  /** of a class record (also one that is being edited), or of a class of a rally by its id */
  function mark(c: { id?: string; badge?: unknown; badgePicture?: unknown } | null | undefined): string {
    if (!c) return '';
    look();
    return markHtml('badge' in c || 'badgePicture' in c ? badgeOf(c) : c.id ? now.classes[c.id] : null);
  }
  const stage = (id: string | undefined): string => (look(), (id && now.stages[id]) || '');

  // ---- read from the Database: at the start, and when something was written ----
  let epoch: unknown = null,
    lookedMs = -Infinity,
    reading: Promise<void> | null = null;
  const epochNow = () => (typeof api !== 'undefined' && api.writeEpoch ? api.writeEpoch() : 0);
  let revision: unknown = null, // of the stages that were read, and one of them to ask with whether anything changed
    probe = '',
    small: Record<string, string> = {};
  async function stagePictures(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    if (!api.catalogue || !api.cataloguePicture) return out;
    // (a run is accepted every minute, a stage is changed once a year: this asks for no picture again when no stage was written)
    if (probe)
      try {
        await api.cataloguePicture('tracks', probe, revision);
        return small;
      } catch {
        probe = '';
      }
    let cursor: unknown = null,
      first = '';
    do {
      const page: Any = await api.catalogue('tracks', { limit: 100, cursor });
      revision = page.revision;
      for (const { record, hasPicture } of page.items) {
        if (!hasPicture) {
          first = record.id;
          continue;
        }
        first ||= record.id;
        const full = () => api.cataloguePicture!('tracks', record.id, page.revision);
        // (512 pixels, as the lists of the Database have it)
        out[record.id] = picture(await (root.CatalogueThumbnails ? root.CatalogueThumbnails.get(JSON.stringify(['tracks', record.id, page.revision]), full) : full())); // prettier-ignore
      }
      cursor = page.next;
    } while (cursor);
    probe = first;
    return (small = out);
  }
  function load(): Promise<void> {
    if (typeof api === 'undefined' || !api.list) return Promise.resolve();
    return (reading ??= (async () => {
      const at = epochNow();
      try {
        const [classes, stages] = await Promise.all([api.list('raceclasses'), stagePictures()]);
        feed(classes, stages);
        epoch = at;
      } catch (e: unknown) {
        // (a list that changed while it was read is read again at the next look)
        if (!/catalogue changed/i.test(String((e as Error)?.message))) console.error('The badges and stage pictures could not be read:', e);
      } finally {
        lookedMs = performance.now();
        reading = null;
      }
    })());
  }
  function look() {
    if (typeof api === 'undefined' || !api.writeEpoch || reading || performance.now() - lookedMs < LOOK_MS || epoch === epochNow()) return;
    lookedMs = performance.now();
    void load();
  }

  const api_ = {
    feed,
    mark,
    markHtml,
    stage,
    art: () => (look(), now),
    load,
    onChange: (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
  };
  root.RallyArt = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyArt: typeof RallyArtLib;
