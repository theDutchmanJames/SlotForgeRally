// The voice of the hall that is open (SlotForge Rally): the commentary (rallycalls.ts) with what it speaks from. It has the Audio Set of the rally, and reads
// it again when another one is chosen or the one in use is saved; its frame knows the records and the personal bests (hallbook.ts); and it says when what
// times a stage is lost or back, all the stages of a board in one sentence. Hall Control makes one for a rally and gives it the notices.
const HallVoiceLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Calls = ReturnType<typeof RallyCalls.create>;
  function create(o: {
    hall: SF.RallyFrameHall;
    nowUs: () => number;
    on: () => boolean;
    /** what times a stage now, and whether it answers (HallTiming.of) */
    source?: (stage: number) => Pick<SF.HallSource, 'id' | 'state'> | null | undefined;
    /** for the tests: how a call is said */
    say?: Parameters<typeof RallyCalls.create>[0]['say'];
  }) {
    const { hall } = o,
      frames = RallyFrame.create({ hall, ...HallPeople.source(hall.event), ...HallBook.source(hall) });
    let open = true,
      asked = 0;
    const calls: Calls = RallyCalls.create({
      frame: () => (open ? frames.frame(o.nowUs()) : null),
      on: o.on,
      driverOf: id => hall.event().entries.find(e => e.entryId === id)?.driverId,
      ...(o.say ? { say: o.say } : {})
    });
    /** the Audio Set as it is chosen and saved now */
    async function read(): Promise<void> {
      if (typeof api === 'undefined') return;
      const turn = ++asked;
      try {
        const r = await RallyRecords.audioSet(hall.cfg(), state.settings?.hallAudioSet, id => api.getRecord!('audiosets', id));
        if (open && turn === asked) calls.use(r ? (Sound.normalize(r) as SF.AudioSet) : null);
      } catch (e) {
        console.error('The Audio Set of the hall:', e);
      }
    }

    // ---- what times the stages ----
    // (a source that did not answer from the start was never lost; one that is another device now is no news either. A keyboard key that takes over changes
    // nothing: the board is still away.)
    let sources = new Map<number, { id: string; bad: boolean; told: boolean }>();
    function boards() {
      const now = new Map<number, { id: string; bad: boolean; told: boolean }>(),
        lost: number[] = [],
        back: number[] = [];
      for (const { stage } of hall.event().stages) {
        const s = o.source?.(stage);
        if (!s) continue;
        const bad = s.state === 'bad',
          was = sources.get(stage),
          same = was?.id === s.id,
          told = same && was!.told;
        if (same && bad && !was!.bad) lost.push(stage);
        if (told && !bad) back.push(stage);
        now.set(stage, { id: s.id, bad, told: bad && (told || lost.includes(stage)) });
      }
      sources = now;
      if (lost.length) calls.board(lost, false);
      if (back.length) calls.board(back, true);
    }
    return {
      hear: calls.hear,
      look() {
        calls.look();
        boards();
      },
      say: calls.say,
      again: calls.again,
      set: calls.set,
      read,
      stop() {
        open = false;
        calls.stop();
      }
    };
  }
  const pub = { create };
  root.HallVoice = pub;
  if (typeof module !== 'undefined') module.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallVoice: typeof HallVoiceLib;
