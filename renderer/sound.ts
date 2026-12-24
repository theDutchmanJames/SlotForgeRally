// Plays the announcements of an audio set: a line with a sound file plays the file, a line with text is spoken by a Windows voice.
// Calls wait in a queue so they do not talk over each other; the important ones (rallycalls.ts) go first and are never dropped.
const SoundLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const A = typeof module !== 'undefined' ? require!('./announcer.js') : root.Announcer;
  const STALL_MS = 10000; // a recording that gives no sign of life for so long is over: the calls behind it go on
  const MAX_FILE = 10000000; // bytes of a sound file (10 MB: about ten minutes of MP3). Sound files are saved inside the database, so there has to be some limit (it was 1.5 MB before 1.1.0)
  const RC = (): typeof RallyCallsLib => (typeof module !== 'undefined' ? require!('./rallycalls.js') : root.RallyCalls);
  const num = (v: string | number | null | undefined, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, n)) : d;
  };

  // a new set has every call with its default sentences
  const CALLS_V = 2; // (the ready-made sentences and calls of a set: 2 is the rework of December 2026)
  function defaultSet(name?: string) {
    const calls: Record<string, SF.AudioCall> = {};
    A.CALLS.forEach((c: (typeof Announcer.CALLS)[number]) => {
      calls[c.id] = { on: c.defaultOn !== false, lines: c.lines.map((text: string) => ({ text, file: '' })) };
    });
    return {
      name: name || 'New audio set',
      voice: '',
      rate: 1,
      pitch: 1,
      volume: 1,
      driverBy: 'name',
      ambVolume: 0.8,
      ambDuck: true,
      ambDuckLevel: 35,
      ambMax: 6,
      ...A.catalogue.cleanSettings({}),
      callsV: CALLS_V,
      calls
    };
  }
  // A saved set with everything a new one has. What this version does not know (the calls and settings of a set made for a lap race) stays in it as it was.
  function normalize(saved: any) {
    // any: an audio set as stored (a record of the file or an import: copied, and filled in here)
    const d = defaultSet(saved && saved.name),
      copy = JSON.parse(JSON.stringify(saved || {}));
    Object.assign(d, copy);
    d.calls = { ...defaultSet().calls, ...(copy.calls || {}) };
    if (copy.calls && !(copy.callsV >= CALLS_V)) upgrade(d.calls, copy.calls);
    d.callsV = Math.max(CALLS_V, Number(copy.callsV) || 0);
    delete d.id;
    return d;
  }
  // A set of before: a call that has exactly the ready-made sentences of then gets those of now; one sentence or recording of its own keeps them all. What
  // was off stays off, also for the calls that came with it.
  function upgrade(calls: Record<string, SF.AudioCall>, saved: Record<string, SF.AudioCall>) {
    for (const c of A.CALLS as typeof Announcer.CALLS) {
      const had = saved[c.id],
        like = saved[A.LIKE[c.id]],
        lines = had?.lines || [],
        old: string[] = A.OLD_LINES[c.id] || [];
      if (had && lines.length && lines.every(l => l && !l.file && !l.only && (!l.mode || l.mode === 'text') && old.includes(String(l.text)))) calls[c.id] = { ...had, lines: c.lines.map(text => ({ text, file: '' })) }; // prettier-ignore
      if (!had && like?.on === false) calls[c.id] = { ...calls[c.id], on: false };
    }
  }
  // the calls of a set as a preset has them (on or off); its sentences and recordings stay
  function profile(set: unknown, name: string) {
    const d = normalize(set);
    RC().applyPreset(d.calls, name);
    return d;
  }
  const diagnostics: { call: string; why: string }[] = [];
  const note = (call: string, why: string) => {
    diagnostics.push({ call, why });
    if (diagnostics.length > 80) diagnostics.shift();
  };
  // A sentence can have conditions (line.only: { driver: id, top: n, time: seconds, gap: seconds }); all that are filled in must hold.
  // facts: what the rally knows about the call: { driverId, place, time (ms), gap (ms) }. A condition about something that is not known does not hold.
  const hasOnly = (o: any) => !!o && ((typeof o.driver === 'string' && o.driver !== '') || o.top > 0 || o.time > 0 || o.gap > 0); // any: the conditions of a sentence ({ driver, top, time, gap }): a condition that is missing compares false
  function passes(only: any, facts: any) {
    // any: the conditions of a sentence; any: the facts of the call: a fact that is missing compares false
    if (!hasOnly(only)) return true;
    const f = facts || {};
    if (typeof only.driver === 'string' && only.driver !== '' && f.driverId !== only.driver) return false;
    if (only.top > 0 && !(f.place >= 1 && f.place <= only.top)) return false;
    if (only.time > 0 && !(f.time > 0 && f.time < only.time * 1000)) return false;
    if (only.gap > 0 && !(f.gap !== null && f.gap !== undefined && f.gap >= 0 && f.gap < only.gap * 1000)) return false;
    return true;
  }
  // what to play for a call: the chosen line (random among those that have something), with its words filled in. null = say nothing
  // A sentence with conditions that hold is chosen before the sentences without conditions; when no sentence has conditions that hold, one without conditions is chosen.
  function choose(
    set: SF.AudioSet | null | undefined,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd: (() => number) | null | undefined,
    facts: SF.SoundFacts | null | undefined
  ) {
    const def = A.CALLS.find((x: (typeof Announcer.CALLS)[number]) => x.id === callId); // a call the set does not know yet (added in a later version) uses its ready-made sentences
    const c =
      set &&
      set.calls &&
      (set.calls[callId] || (def && { on: def.defaultOn !== false, lines: def.lines.map((text: string) => ({ text, file: '' })) }));
    if (!c || c.on === false) return null;
    const lines = (c.lines || []).filter((l: SF.AudioLine) => {
      if (!l) return false;
      const file = String(l.file || '').startsWith('data:'),
        text = !!String(l.text || '').trim();
      return l.mode === 'file' ? file : l.mode === 'both' ? file && text : l.mode === 'text' ? text : file || text;
    });
    if (!lines.length) return null;
    const fit = lines.filter(
        (l: SF.AudioLine) =>
          passes(l.only, facts) &&
          ((l.file && l.mode !== 'both' && l.mode !== 'text') ||
            !def ||
            (() => {
              const check = A.catalogue.inspect(l.text, def, vars);
              return !check.unknown.length && !check.missing.length;
            })())
      ),
      special = fit.filter((l: SF.AudioLine) => hasOnly(l.only)),
      pool = special.length ? special : fit;
    if (!pool.length) return null;
    const l = pool[Math.min(pool.length - 1, Math.floor((rnd || Math.random)() * pool.length))];
    return l.file && String(l.file).startsWith('data:') && l.mode !== 'text'
      ? { file: l.file, ...(l.mode === 'both' ? { text: A.fill(l.text, vars) } : {}) }
      : { text: A.fill(l.text, vars) };
  }

  // a number from lo to hi; a set that does not have the setting yet (or text that is no number) uses `fallback`
  const bounded = (v: string | number | null | undefined, fallback: number, lo: number, hi: number) => {
    const n = Number(v);
    return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const S: SF.SoundState = {
    queue: [],
    busy: false,
    gen: 0,
    backend: null,
    log: [],
    cool: new Map(),
    now: () => Date.now(),
    ambBackend: null,
    amb: { items: [], pending: [], duck: false, log: [] },
    later: (fn: () => void, ms: number) => setTimeout(fn, ms),
    unlater: (t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>)
  }; // (gen: counts the times everything was stopped; a call that was cut off must not release the one that came after it)
  // (2.4.0) the speaker the set plays on, or the stage of the call. The browser can only speak on the speaker Windows uses: for another one
  // Windows makes the sentence into a sound (voicefile.ts); where that is not possible the voice stays on the speaker Windows uses
  let sinkId = '';
  const toSink = (a: HTMLAudioElement) => {
    if (sinkId && a && typeof a.setSinkId === 'function') a.setSinkId(sinkId).catch(() => {});
  };
  const sink = (id: unknown) => {
    const was = sinkId;
    sinkId = typeof id === 'string' ? id : '';
    if (sinkId && !was) asSound('', null); // (gets the voice ready)
  };
  const asSound = (text: string, o: SF.SoundVoice | null): Promise<string> => {
    const make = root.api?.voiceFile;
    return make ? Promise.resolve(make({ text, voice: o?.voice, rate: o?.rate, pitch: o?.pitch })).catch(() => '') : Promise.resolve('');
  };
  // (2.4.0) a sentence with a recorded driver name (the announcer marks it ⟦driverId⟧): the words, the recording, the words
  const MARK = /⟦([^⟧]+)⟧/g;
  function piecesOf(text: string | null | undefined, names: SF.AudioSet['names']) {
    const s = String(text || ''),
      out = [];
    let last = 0;
    s.replace(MARK, (m, id, at) => {
      if (at > last) out.push({ text: s.slice(last, at) });
      const n = (names && names[id]) || {};
      out.push(n.file ? { file: n.file } : { text: n.say || n.name || '' });
      last = at + m.length;
      return m;
    });
    if (last < s.length) out.push({ text: s.slice(last) });
    return out.filter((p: SF.SoundWhat) => p.file || String(p.text).trim());
  }
  // the browser's own voices and sound player (replaced in tests)
  function browser() {
    let cur: any = null; // any: what is playing now (an utterance or an Audio of the page, with its done and its timer): held here, so that the browser does not collect it before it has ended, and so that it can be ended
    const end = (c: any) => {
      // any: what plays now (see cur)
      if (cur === c) cur = null;
      clearTimeout(c.t);
      c.done();
    };
    return {
      voices: () => (root.speechSynthesis ? root.speechSynthesis.getVoices() : []),
      speak(text: string | undefined, o: SF.SoundVoice, done: () => void) {
        if (!sinkId || !root.api?.voiceFile) return this.say(text, o, done);
        const c = { wait: true, done, t: null };
        cur = c;
        asSound(String(text || ''), o).then(url => {
          if (cur !== c) return; // (stopped meanwhile)
          cur = null;
          if (url) this.file(url, o, done);
          else this.say(text, o, done);
        });
      },
      say(text: string | undefined, o: SF.SoundVoice, done: () => void) {
        if (!root.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return done();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = o.rate;
        u.pitch = o.pitch;
        u.volume = o.volume;
        const v = o.voice && root.speechSynthesis.getVoices().find((x: SpeechSynthesisVoice) => x.name === o.voice);
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        }
        const c = { u, done, t: setTimeout(() => end(c), Math.max(5000, (String(text).length * 200) / (o.rate || 1))) }; // (a voice that never says it has finished does not hold up the calls that follow)
        cur = c;
        u.onend = u.onerror = () => end(c);
        root.speechSynthesis.speak(u);
      },
      file(url: string, o: SF.SoundVoice, done: () => void) {
        try {
          const a = new root.Audio(url);
          a.volume = o.volume;
          toSink(a);
          const c: any = { a, done, t: null }; // any: see cur
          cur = c;
          const alive = () => {
            if (cur !== c) return;
            clearTimeout(c.t);
            c.t = setTimeout(() => {
              note('file', 'A recording stopped playing');
              a.onended = a.onerror = a.ontimeupdate = null;
              try {
                a.pause();
              } catch (e) {
                /* it is gone */
              }
              end(c);
            }, STALL_MS);
          };
          alive();
          a.ontimeupdate = alive;
          a.onended = a.onerror = () => end(c);
          const p = a.play();
          if (p && p.catch) p.catch(() => end(c));
        } catch (e) {
          done();
        }
      },
      stop() {
        if (root.speechSynthesis) root.speechSynthesis.cancel();
        const c = cur;
        if (c && c.wait) end(c);
        if (c && c.a) {
          try {
            c.a.onended = c.a.onerror = null;
            c.a.pause();
          } catch (e) {
            /* it is gone */
          }
          end(c);
        } // (a recorded file stops too, not only the voice)
      }
    };
  }
  const be = (): SF.SoundBackend => S.backend || (S.backend = browser());
  function next() {
    if (S.busy) return;
    const it = S.queue.shift();
    if (!it) return;
    if (it.expiry && S.now() > it.expiry) {
      note(it.callId, 'Expired while waiting');
      if (it.after) it.after();
      return next();
    }
    S.busy = true;
    S.cur = it;
    ambDuck(true);
    let over = false;
    const gen = S.gen; // (while a call is said, the ambient sounds are lowered, when the set says so)
    const done = () => {
      if (over) return;
      over = true;
      const mine = gen === S.gen;
      if (mine) S.busy = false;
      if (typeof it.after === 'function') {
        try {
          it.after();
        } catch (e) {
          /* what follows a call never breaks the sound */
        }
      }
      if (mine) {
        next();
        if (!S.busy) ambDuck(false);
      }
    }; // (a call that was cut off by an urgent one or by Stop ends without starting the next, which is already going)
    const o = {
      rate: num(it.set.rate, 1, 0.5, 2),
      pitch: num(it.set.pitch, 1, 0, 2),
      volume: num(it.set.volume, 1, 0, 1),
      voice: it.set.voice || ''
    };
    sink(it.set.sink); // (always: a call without a speaker of its own does not stay on the one of the call before)
    // the words, with a recorded name played where the announcer marked it
    const speakText = (text: string | undefined, then: () => void) => {
      if (!MARK.test(String(text || ''))) return be().speak(text, o, then);
      MARK.lastIndex = 0;
      const parts = piecesOf(text, it.set.names);
      const go = (i: number) => {
        if (i >= parts.length || gen !== S.gen) return then();
        const p: SF.SoundWhat = parts[i];
        if (p.file) be().file(p.file, o, () => go(i + 1));
        else be().speak(p.text, o, () => go(i + 1));
      };
      go(0);
    };
    S.log.push(it.what.file ? 'file' : String(it.what.text || '').replace(MARK, ''));
    if (S.log.length > 200) S.log.splice(0, S.log.length - 200);
    if (it.what.file)
      be().file(it.what.file, o, () => {
        if (it.what.text && gen === S.gen) speakText(it.what.text, done);
        else done();
      });
    else speakText(it.what.text, done);
  }
  // "not again within N seconds": a call of the set (call.cooldown, call.coolFor 'driver' = counted for each driver) that was said lately is not said again; a call that is held back does not start a new wait
  function cooling(set: SF.AudioSet, callId: string, vars: SF.SoundVars | null | undefined, facts: SF.SoundFacts | null | undefined) {
    const c = set && set.calls && set.calls[callId],
      secs = num(c && c.cooldown, 0, 0, 3600);
    if (!(secs > 0)) return false;
    const who = c!.coolFor === 'driver' ? '|' + ((facts && facts.driverId) || (vars && vars.driver) || '') : '',
      key = (set.id || set.name || '') + '|' + callId + who,
      t = S.now();
    if (S.cool.has(key) && t - S.cool.get(key)! < secs * 1000) return true;
    S.cool.set(key, t);
    return false;
  }
  // ---- Ambient Rally Sounds (1.48.0) ----
  // Sound files the user brings, played on a channel of their own: they do not wait in the queue of the spoken calls, are not cut off by an urgent call, and any number (up to the limit of the set) can play
  // at the same time as each other and as the voice. A sound starts at a moment of the rally (rallycalls.ts; Announcer.AMBIENT says which: on) and can be cut short by another (stop).
  // set: ambVolume (0 to 1), ambDuck (lower them while a call is said), ambDuckLevel (percent they are lowered to), ambMax (most sounds at once); call: vol (percent), delay (seconds), who, cut.
  // A sound with loop: true (1.50.0) plays again and again from its start moment until its stop moment; it fades in and out (call.fadeIn 2 and call.fadeOut 3 seconds when not set), is only started once and is not counted in ambMax.
  const ambOf = (set: SF.AudioSet | null | undefined) => ({
    volume: num(set && set.ambVolume, 0.8, 0, 1),
    duck: !(set && set.ambDuck === false),
    level: num(set && set.ambDuckLevel, 35, 0, 100) / 100,
    max: Math.round(num(set && set.ambMax, 6, 1, 16))
  });
  const ambVol = (set: SF.AudioSet | null | undefined, call: SF.AudioCall | null | undefined, ducked: boolean) => {
    const o = ambOf(set);
    return Math.max(0, Math.min(1, ((o.volume * num(call && call.vol, 100, 0, 100)) / 100) * (ducked && o.duck ? o.level : 1)));
  };
  // the browser's own player (replaced in tests): play(url, volume, ended, { loop, sink }) returns { stop(), volume(v) }
  function ambientBrowser() {
    return {
      play(url: string, vol: number, ended: () => void, o: { loop?: boolean; sink?: string }) {
        try {
          const a = new root.Audio(url);
          a.volume = vol;
          // (the speaker of its own set: the one of the call that is being said can be another)
          if (o?.sink && typeof a.setSinkId === 'function') a.setSinkId(o.sink).catch(() => {});
          a.loop = !!(o && o.loop);
          a.onended = a.onerror = ended;
          const p = a.play();
          if (p && p.catch) p.catch(() => ended());
          return {
            stop() {
              try {
                a.onended = a.onerror = null;
                a.pause();
              } catch (e) {
                /* it is gone */
              }
            },
            volume(v: number) {
              try {
                a.volume = v;
              } catch (e) {
                /* it is gone */
              }
            }
          };
        } catch (e) {
          ended();
          return null;
        }
      }
    };
  }
  const abe = () => S.ambBackend || (S.ambBackend = ambientBrowser());
  const ambEnd = (it: SF.AmbientItem) => {
    const i = S.amb.items.indexOf(it);
    if (i >= 0) S.amb.items.splice(i, 1);
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
  };
  const ambHalt = (it: SF.AmbientItem) => {
    ambEnd(it);
    try {
      if (it.h) it.h.stop();
    } catch (e) {
      /* it is gone */
    }
  };
  // lower the sounds that play (and the ones that start while it lasts) while a call is said, back up when it is over
  // the volume of a sound that plays: the volume of the set and of the sound, lowered while a call is said, and the fade of a loop
  const ambApply = (it: SF.AmbientItem) => {
    try {
      if (it.h) it.h.volume(ambVol(it.set, it.call, S.amb.duck) * it.fade);
    } catch (e) {
      /* it is gone */
    }
  };
  function ambDuck(on: boolean) {
    if (S.amb.duck === on) return;
    S.amb.duck = on;
    S.amb.items.forEach(ambApply);
  }
  // fade a sound (a loop) to a volume factor (1 = full, 0 = silent) in some seconds, in steps of a tenth of a second; done: called when it has got there
  function ambFade(it: SF.AmbientItem, to: number, secs: number, done?: () => void) {
    if (it.fadeTimer !== null && it.fadeTimer !== undefined) {
      S.unlater(it.fadeTimer);
      it.fadeTimer = null;
    }
    const from = it.fade,
      steps = Math.round(secs * 10);
    let n = 0;
    if (!(steps >= 1)) {
      it.fade = to;
      ambApply(it);
      if (done) done();
      return;
    }
    const tick = () => {
      n++;
      it.fade = from + (to - from) * Math.min(1, n / steps);
      ambApply(it);
      if (n >= steps) {
        it.fadeTimer = null;
        if (done) done();
      } else it.fadeTimer = S.later(tick, 100);
    };
    it.fadeTimer = S.later(tick, 100);
  }
  // which car a moment is about (the service that ends is the one that began): the lane, else the driver
  const ambKey = (vars: SF.SoundVars | null | undefined, facts: SF.SoundFacts | null | undefined) =>
    String(vars && vars.lane !== undefined && vars.lane !== '' ? vars.lane : (vars && vars.driver) || (facts && facts.driverId) || '');
  function ambStart(set: SF.AudioSet, id: string, call: SF.AudioCall, file: string, key: string, loop?: boolean) {
    const max = ambOf(set).max,
      items = S.amb.items,
      fin = num(call && call.fadeIn, 2, 0, 30);
    if (!loop)
      for (
        let plain = items.filter((i: SF.AmbientItem) => !i.loop);
        plain.length >= max;
        plain = items.filter((i: SF.AmbientItem) => !i.loop)
      )
        ambHalt(plain[0]); // (the oldest makes room: a new sound matters more than one that has played a while; the loops are not counted)
    const it: SF.AmbientItem = { id, key, set, call, h: null, loop: !!loop, fade: loop && fin > 0 ? 0 : 1, out: false, fadeTimer: null };
    items.push(it);
    S.amb.log.push({ id, file: file.slice(0, 40), volume: ambVol(set, call, S.amb.duck) * it.fade, loop: !!loop });
    if (S.amb.log.length > 200) S.amb.log.splice(0, S.amb.log.length - 200);
    try {
      it.h = abe().play(file, ambVol(set, call, S.amb.duck) * it.fade, () => ambEnd(it), {
        loop: !!loop,
        sink: typeof set.sink === 'string' ? set.sink : ''
      });
    } catch (e) {
      ambEnd(it);
    } // (a player that cannot play leaves nothing behind that would take the place of another sound)
    if (loop && fin > 0 && items.includes(it)) ambFade(it, 1, fin);
    return it;
  }
  // an event cuts a sound that has not ended (or has not started: the delay is waiting) for the same car
  // (a loop fades out first, and is gone when it has)
  function ambCut(id: string, key: string) {
    S.amb.pending = S.amb.pending.filter((p: SF.AmbientPending) => {
      if (p.id === id && p.key === key) {
        S.unlater(p.timer);
        return false;
      }
      return true;
    });
    S.amb.items
      .filter((it: SF.AmbientItem) => it.id === id && it.key === key)
      .forEach((it: SF.AmbientItem) => {
        if (!it.loop) return ambHalt(it);
        if (it.out) return;
        it.out = true;
        ambFade(it, 0, num(it.call && it.call.fadeOut, 3, 0, 30), () => ambHalt(it));
      });
  }
  // one ambient sound (def of Announcer.AMBIENT) for an event: null when it is off, has no file, is for the leader only, or is cooling down
  function ambPlay(
    set: SF.AudioSet,
    def: (typeof Announcer.AMBIENT)[number],
    vars: SF.SoundVars | null | undefined,
    facts: SF.SoundFacts | null | undefined,
    rnd: (() => number) | null | undefined
  ) {
    const c = set.calls && set.calls[def.id];
    if (!c || c.on === false) return null;
    if ((def.opts || []).includes('who') && c.who === 'leader' && facts?.place !== 1) return null; // (only the leader of the rally)
    const what: SF.SoundWhat | null = choose(set, def.id, vars, rnd, facts);
    if (!what || !what.file) return null;
    if (cooling(set, def.id, vars, facts)) return null;
    const key = def.loop ? 'loop' : ambKey(vars, facts),
      delay = num(c.delay, 0, 0, 30);
    if (def.loop) {
      // a loop plays once at a time: one that is playing goes on (one that was fading out comes back), one that is waiting for its delay is not started twice
      const on = S.amb.items.find((i: SF.AmbientItem) => i.id === def.id);
      if (on) {
        if (on.out) {
          on.out = false;
          ambFade(on, 1, num(c.fadeIn, 2, 0, 30));
        }
        return null;
      }
      if (S.amb.pending.some((p: SF.AmbientPending) => p.id === def.id)) return null;
    }
    if (delay > 0) {
      const p: SF.AmbientPending = { id: def.id, key, timer: null };
      p.timer = S.later(() => {
        S.amb.pending = S.amb.pending.filter((x: SF.AmbientPending) => x !== p);
        try {
          ambStart(set, def.id, c, what.file!, key, def.loop);
        } catch (e) {
          /* a sound problem never stops the rally */
        }
      }, delay * 1000);
      S.amb.pending.push(p);
    } else ambStart(set, def.id, c, what.file, key, def.loop);
    return { id: def.id, file: what.file };
  }
  // a moment of the rally (rallycalls.ts): the ambient sounds that end because of it, then the ones that start because of it
  function ambientFor(
    set: SF.AudioSet | null | undefined,
    event: string,
    vars: SF.SoundVars | null | undefined,
    facts: SF.SoundFacts | null | undefined,
    rnd: (() => number) | null | undefined
  ) {
    if (!set || !set.calls) return [];
    const key = ambKey(vars, facts);
    A.AMBIENT.forEach((def: (typeof Announcer.AMBIENT)[number]) => {
      if ((def.stop || []).includes(event) && (set.calls![def.id] || {}).cut !== false) ambCut(def.id, def.loop ? 'loop' : key);
    });
    return A.AMBIENT.filter((def: (typeof Announcer.AMBIENT)[number]) => def.on.includes(event))
      .map((def: (typeof Announcer.AMBIENT)[number]) => ambPlay(set, def, vars, facts, rnd))
      .filter(Boolean);
  }
  function ambStopAll() {
    S.amb.pending.forEach((p: SF.AmbientPending) => S.unlater(p.timer));
    S.amb.pending = [];
    S.amb.items.slice().forEach(ambHalt);
    S.amb.duck = false;
  }
  // a sound of the set played at once (the Test button of the audio editor): with the volume of the set and of the call
  function ambientTest(set: SF.AudioSet, id: string, file: string) {
    if (!file || !String(file).startsWith('data:')) return false;
    try {
      ambStart(set, id, (set.calls && set.calls[id]) || {}, file, 'test');
      return true;
    } catch (e) {
      return false;
    }
  }
  // forget what was said lately (for a test)
  const resetCool = () => {
    S.cool = new Map();
  };
  // say a call now (or as soon as the earlier ones are done); returns what was played, or null. after: called once when it has been said (or could not be played)
  function say(
    set: SF.AudioSet,
    callId: string,
    vars: SF.SoundVars | null | undefined,
    rnd?: (() => number) | null,
    after?: () => void,
    facts?: SF.SoundFacts | null
  ) {
    const what = choose(set, callId, vars, rnd, facts);
    if (!what) {
      note(callId, 'Disabled, empty, or no message matches the facts and available values');
      return null;
    }
    if (cooling(set, callId, vars, facts)) {
      note(callId, 'Minimum repeat interval');
      return null;
    }
    // Who goes first (announcer.ts Rank): 1 right away, 2 must be heard, 3 news, 4 an extra. A 1 cuts off news and extras, when the set lets it, but never a
    // 1 or a 2. When it is busy the extras make way first, then the news; a 1 or a 2 is never dropped and never too old.
    const rank: number = RC().rank(callId),
      important = rank <= 2;
    if (rank === 1 && S.busy && S.cur && !S.cur.important && (set as { rally?: { interrupt?: boolean } }).rally?.interrupt !== false) {
      note(S.cur.callId, 'Cut off by an urgent call');
      S.gen++;
      S.busy = false;
      if (be().stop) be().stop!();
    }
    // (what is still true a while later waits longer, and a newer one takes its place: there is one leader)
    const lasting = RC().lasting(callId, vars) as string;
    if (lasting) S.queue = S.queue.filter((x: SF.SoundQueueItem) => x.lasting !== lasting);
    const waiting = S.queue.filter((x: SF.SoundQueueItem) => !x.important);
    if (!important && waiting.length > 3) {
      const old =
        waiting.find((x: SF.SoundQueueItem) => x.rank === 4 && !x.lasting) ||
        (rank === 3 && waiting.find((x: SF.SoundQueueItem) => !x.lasting));
      if (!old) {
        note(callId, 'Too busy for this call');
        return null;
      }
      note(old.callId, 'Replaced by newer commentary');
      S.queue = S.queue.filter((x: SF.SoundQueueItem) => x !== old);
    }
    const age = num(set.queueAge, 12, 0, 120) * (lasting ? 4 : 1);
    const item = { set, what, after, callId, rank, important, vars, lasting, expiry: age && !important ? S.now() + age * 1000 : 0 };
    const first = S.queue.findIndex((x: SF.SoundQueueItem) => x.rank > rank);
    if (first >= 0) S.queue.splice(first, 0, item);
    else S.queue.push(item);
    next();
    return what;
  }
  // calls that wait and are no news any more: a car that already drives need not be called
  function drop(ids: readonly string[], no: unknown, stage: unknown) {
    S.queue = S.queue.filter((x: SF.SoundQueueItem) => !(ids.includes(x.callId) && x.vars?.no === no && x.vars?.stage === stage));
  }
  function stop() {
    S.queue = [];
    S.busy = false;
    S.gen++;
    ambStopAll();
    if (S.backend && S.backend.stop) S.backend.stop();
    else if (root.speechSynthesis) root.speechSynthesis.cancel();
  }
  const voices = () => {
    try {
      return be().voices ? be().voices!() : [];
    } catch (e) {
      return [];
    }
  };

  // The voice report (1.16.1): the voices the app is offered by the browser inside it, and what Windows lists (voicereport.js: host = { windows, os, parts: [{ title, lines }] }), as text
  // that can be copied and sent. o: { ua (the browser's name), voices: [{ name, lang, localService }], host }
  function reportText(o: SF.VoiceReportInput | null | undefined) {
    o = o || {};
    const ua = String(o.ua || ''),
      pick = (re: RegExp, label: string) => {
        const m = re.exec(ua);
        return m ? `${label} ${m[1]}` : '';
      },
      voices = o.voices || [],
      host = o.host || null;
    const lines = [
      'SlotForge Rally: voice report',
      [pick(/Electron\/([\d.]+)/, 'Electron'), pick(/Chrome\/([\d.]+)/, 'Chromium')].filter(Boolean).join(', ') +
        (host && host.os ? ` on ${host.os}` : ''),
      '',
      `Voices the app is offered (${voices.length}):`,
      ...(voices.length
        ? voices.map(
            (v: { name: string; lang?: string; localService?: boolean }) =>
              `  ${v.name} | ${v.lang || '?'} | ${v.localService === false ? 'online' : 'on this computer'}`
          )
        : ['  (none)'])
    ];
    if (!host) lines.push('', 'The voice lists of Windows could not be asked.');
    else if (!host.windows) lines.push('', 'This computer is not running Windows, so there are no Windows voice lists to show.');
    else
      (host.parts || []).forEach((p: { title: string; lines?: string[] }) =>
        lines.push('', `${p.title}:`, ...(p.lines || []).map((l: string) => `  ${l}`))
      );
    return lines.join('\n');
  }

  const api = {
    sink,
    MAX_FILE,
    reportText,
    bounded,
    defaultSet,
    normalize,
    profile,
    diagnostics,
    choose,
    passes,
    hasOnly,
    say,
    drop,
    resetCool,
    stop,
    voices,
    ambientOf: ambOf,
    ambientFor,
    ambientStop: ambStopAll,
    ambientTest,
    state: S
  };
  root.Sound = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Sound: typeof SoundLib;
