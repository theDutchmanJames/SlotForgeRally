// Service cards that racers send from their phones (SlotForge Rally, "Racers choose on their phone"): a card is a proposal that waits for the desk, or
// counts at once when the club has switched that on and the desk has not chosen itself. One card waits per car and stop: a new one replaces it. They live as
// long as the running hall and are not stored: after a restart a racer sends the card again. Pure: no page.
const ServiceAskLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof RallyGameLib = node ? require!('../rallygame.js') : root.RallyGame;
  const P: typeof PhoneCardLib = node ? require!('../phonecard.js') : root.PhoneCard;
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  type Session = ReturnType<typeof HallRunLib.create>;
  type Card = SF.RallyServiceCard;
  interface Ask extends SF.RallyPhoneAsk {
    entryId: string;
    loop: number;
    /** 'iPhone · Safari' */
    device: string;
    wall: number;
  }
  const all = new WeakMap<Session, Map<string, Ask>>();
  let turn = 0; // goes up with everything a screen should draw again
  const mapOf = (s: Session) => all.get(s) || (all.set(s, new Map()), all.get(s)!);
  const inputOf = (s: Session) => G.ofScene(s.scene());
  const keyOf = (v: { entryId: string; loop: number }) => `${v.entryId}@${v.loop}`;
  const set = (a: Ask, state: Ask['state']) => {
    a.state = state;
    turn++;
  };

  /** keeps a card with the event; '' or why not */
  function store(s: Session, entryId: string, loop: number, card: Card, by?: string): string {
    const x = inputOf(s),
      ctx = s.ctx(by);
    return s.take(s.hall.change(() => G.setCard(x, entryId, loop, card, ctx), ctx)).error || '';
  }
  // (a set that was worn already when the rally began is something the desk knows)
  const worn = (card: Card, stop: SF.RallyGameStop): Card =>
    !stop.loop && stop.own?.wear !== undefined && stop.own.tyres === card.tyres ? { ...card, wear: stop.own.wear } : card;
  /** the cards that wait for the desk; one whose car was called meanwhile is too late */
  function waiting(s: Session, x = inputOf(s)): Ask[] {
    const list = [...mapOf(s).values()].filter(a => a.state === 'waiting');
    for (const a of list) if (G.stopsOf(x, a.entryId).find(v => v.loop === a.loop)?.state !== 'open') set(a, 'late');
    return list.filter(a => a.state === 'waiting');
  }
  const askOf = (s: Session, v: { entryId: string; loop: number }): Ask | null => mapOf(s).get(keyOf(v)) || null;

  /** a card from a phone, after the server checked it; it is checked again here, with the hall as it is now */
  function run(s: Session | null, c: SF.RallyPhoneCard, on: { service: boolean; atOnce: boolean }): SF.LiveAnswer {
    const no = (error: string): SF.LiveAnswer => ({ ok: false, error });
    if (!s) return no('No rally is open in Hall Control.');
    if (!on.service) return no('Choosing on the phone is switched off.');
    const x = inputOf(s),
      stop = G.stopsOf(x, c.entryId).find(v => v.loop === c.loop);
    if (!stop || !P.has(x.cfg)) return no('This car has no such service.');
    if (stop.state !== 'open') return no(P.word({ stop, advice: 0, causes: {}, ask: null }, false)![2]);
    const card = P.check(stop, x.cfg.game, c.card);
    if (!card) return no('This card is not possible any more. Look again before you send it.');
    // (a card of the desk is never written over by a phone)
    const free = !stop.own || /^phone/i.test(stop.own.by || ''),
      a: Ask = { entryId: c.entryId, loop: c.loop, card, device: c.device, wall: s.clock.wall(), state: 'waiting' };
    if (on.atOnce && free) {
      const error = store(s, c.entryId, c.loop, worn(card, stop), `Phone (${c.device})`);
      if (error) return no(error);
      a.state = 'accepted';
    }
    mapOf(s).set(keyOf(a), a);
    turn++;
    return { ok: true };
  }
  /** the desk accepts a card; '' or why not */
  function accept(s: Session, v: { entryId: string; loop: number }, by = s.ctx().by): string {
    const a = askOf(s, v);
    if (a?.state !== 'waiting') return 'This card does not wait any more.';
    const x = inputOf(s),
      stop = G.stopsOf(x, a.entryId).find(o => o.loop === a.loop),
      card = stop && P.check(stop, x.cfg.game, a.card);
    if (stop?.state === 'open' && !card) return 'This card is not possible any more: the car or the rules changed after it was sent.';
    const error = store(s, a.entryId, a.loop, card && stop ? worn(card, stop) : a.card, `Phone, accepted by ${by}`);
    if (!error) set(a, 'accepted');
    return error;
  }
  function refuse(s: Session, v: { entryId: string; loop: number }): void {
    const a = askOf(s, v);
    if (a?.state === 'waiting') set(a, 'refused');
  }
  /** a card of the desk itself: what the phone sent does not wait any more */
  function keep(s: Session, entryId: string, loop: number, card: Card, by?: string): string {
    const error = store(s, entryId, loop, card, by),
      a = askOf(s, { entryId, loop });
    if (!error && a) set(a, 'desk');
    return error;
  }
  /** the cards that wait, for the Director's page on a phone (RallyFrame.asks); null: none */
  function list(s: Session): SF.RallyFrameAsk[] | null {
    if (![...mapOf(s).values()].some(a => a.state === 'waiting')) return null;
    const x = inputOf(s);
    const out = waiting(s, x).map(a => {
      const stop = G.stopsOf(x, a.entryId).find(v => v.loop === a.loop)!,
        look = G.look(x, stop, a.card);
      return { entryId: a.entryId, loop: a.loop, wall: a.wall, text: P.text(x.cfg, stop, a.card), time: a.loop && x.cfg.game.service.mode !== 'off' ? `${T.mmss(look.minutes * 60000)} of ${T.mmss(look.budget * 60000)}${look.lateMin ? ` · ${look.lateMin} min late` : ''}` : '' }; // prettier-ignore
    });
    return out.length ? out.sort((a, b) => a.wall - b.wall) : null;
  }
  /** what the phones get (RallyFrame.phone) */
  function frame(s: Session, atOnce: boolean): SF.RallyFramePhone | null {
    const x = inputOf(s);
    waiting(s, x);
    return P.of(x, atOnce, v => {
      const a = askOf(s, v);
      return a && { state: a.state, card: a.card };
    });
  }

  const api = { run, accept, refuse, keep, waiting, askOf, list, frame, turn: () => turn };
  root.ServiceAsk = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ServiceAsk: typeof ServiceAskLib;
