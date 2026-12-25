// The pins of a SlotForge Rally board as its pages change them (rallyboardui.ts, rallyboardpage.ts): the pins by stage slot, what is free, a role given to a
// pin, what is not on the board yet in words, what the sources of the stages become when the board is saved, and finding the sensors with a car. A layout
// (SF.RallyBoardLayout) is never changed in place: every function gives a new one. Pure: no page, no board.
const RallyPinsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K: typeof RallyLinkLib = typeof module !== 'undefined' ? require!('./rallylink.js') : root.RallyLink;
  type Layout = SF.RallyBoardLayout;
  type InRole = SF.RallyBoardInRole;
  type OutRole = SF.RallyBoardOutRole;
  type Role = InRole | OutRole;
  const REDS: OutRole[] = ['red1', 'red2', 'red3', 'red4', 'red5'];
  const isIn = (r: Role): r is InRole => K.IN_KEYS.includes(r as InRole);
  const copy = (l: Layout): Layout => structuredClone(l);
  const label = (l: Layout, slot: number, r: Role) => {
    if (r === 'lap1' && l.slots[slot - 1]?.inputs.lap2) return 'Lap line · lane 1';
    if (r === 'lap2') return 'Lap line · lane 2';
    return (isIn(r) ? K.IN_ROLES : K.OUT_ROLES).find(x => x.key === r)!.label;
  };

  // 'D22–27', 'D8 · D11', 'GPIO 16–19, 21': pins that follow each other are said once
  function span(pins: readonly string[]): string {
    const out: { p: string; a: number; b: number }[] = [];
    for (const x of pins) {
      const m = /^(\D+)(\d+)$/.exec(x);
      if (!m) continue;
      const p = m[1] === 'IO' ? 'GPIO ' : m[1],
        n = Number(m[2]),
        last = out[out.length - 1];
      if (last && last.p === p && last.b === n - 1) last.b = n;
      else out.push({ p, a: n, b: n });
    }
    return out
      .map((x, i) => {
        const same = i > 0 && out[i - 1].p === x.p;
        return (same ? (x.p === 'GPIO ' ? ', ' : ' · ' + x.p) : (i ? ' · ' : '') + x.p) + (x.a === x.b ? x.a : `${x.a}–${x.b}`);
      })
      .join('');
  }

  // ---- the table: a row per function of a slot; the start lights together ----
  type Row = { pins: string[]; text: string; roles: Role[]; label: string; out: boolean; fast: boolean; slow: boolean; inv: number; blackoutMs?: number; edge?: 'b' | 'c' }; // prettier-ignore
  function rows(l: Layout, slot: number, board: unknown): Row[] {
    const s = l.slots[slot - 1],
      fast = K.infoOf(board).fast,
      out: Row[] = [];
    if (!s) return out;
    for (const r of K.IN_KEYS) {
      const p = s.inputs[r];
      if (!p) continue;
      out.push({ pins: [p.pin], text: K.pinLabel(p.pin), roles: [r], label: label(l, slot, r), out: false, fast: r !== 'marshal' && fast.has(p.pin), slow: r !== 'marshal' && !fast.has(p.pin), inv: p.inv, blackoutMs: p.blackoutMs, edge: p.edge }); // prettier-ignore
    }
    const lit = REDS.filter(r => s.outputs[r]),
      reds = lit.map(r => s.outputs[r]!.pin),
      add = (roles: OutRole[], text: string) =>
        out.push({ pins: roles.map(r => s.outputs[r]!.pin), text: span(roles.map(r => s.outputs[r]!.pin)), roles, label: text, out: true, fast: false, slow: false, inv: s.outputs[roles[0]]!.inv }); // prettier-ignore
    const together = reds.length === 5 && !!s.outputs.green && span([...reds, s.outputs.green.pin]).replace(/[^·,]/g, '') === '';
    if (together) add([...lit, 'green'], 'Start lights · 5 reds + green');
    else {
      if (lit.length) add(lit, lit.length === 1 ? 'Start light · red' : `Start lights · reds 1–${lit.length}`);
      if (s.outputs.green) add(['green'], 'Start lights · green');
    }
    if (s.outputs.amber) add(['amber'], 'Start lights · amber (never lit)');
    if (s.outputs.power) add(['power'], 'Power relay');
    if (s.outputs.beep) add(['beep'], 'Beeper');
    // (the relay before the marshal's button, as people wire it)
    const button = out.findIndex(x => x.roles[0] === 'marshal');
    if (button >= 0) out.push(...out.splice(button, 1));
    return out;
  }
  // every pin that has a function: pin -> { slot, role }
  function used(l: Layout): Map<string, { slot: number; role: Role }> {
    const m = new Map<string, { slot: number; role: Role }>();
    l.slots.forEach((s, i) => {
      for (const r of K.IN_KEYS) if (s.inputs[r]) m.set(s.inputs[r]!.pin, { slot: i + 1, role: r });
      for (const r of K.OUT_KEYS) if (s.outputs[r]) m.set(s.outputs[r]!.pin, { slot: i + 1, role: r });
    });
    return m;
  }
  const chainOwns = (l: Layout, pin: string, board: unknown) => l.options.sr > 0 && K.chainPins(board).includes(pin);
  function free(l: Layout, board: unknown) {
    const u = used(l),
      i = K.infoOf(board),
      left = i.pins.filter(p => !u.has(p) && !chainOwns(l, p, board)),
      fast = left.filter(p => i.fast.has(p) && !i.noInput.has(p)),
      rest = left.filter(p => !fast.includes(p)),
      q = Array.from({ length: 8 * l.options.sr }, (_, n) => 'Q' + n).filter(p => !u.has(p));
    return { fast, rest, q, slots: l.slots.map((s, n) => (Object.keys(s.inputs).length + Object.keys(s.outputs).length ? 0 : n + 1)).filter(Boolean) }; // prettier-ignore
  }

  // ---- changes ----
  // why a pin cannot have a role now ('' = it can): the board would refuse it
  const problem = (l: Layout, pin: string, role: Role, board: unknown) => K.problemOf(pin, role, board, l.options.sr);
  // a role on a pin (null: the role has no pin any more); the pin leaves what it was
  function setRole(l: Layout, slot: number, role: Role, pin: string | null, more: Partial<SF.RallyBoardInPin> = {}): Layout {
    const n = copy(l),
      s = n.slots[slot - 1],
      oldIn = isIn(role) ? s.inputs[role] : undefined,
      oldOut = isIn(role) ? undefined : s.outputs[role];
    if (pin) freePin(n, pin);
    if (isIn(role)) {
      if (!pin) delete s.inputs[role];
      else s.inputs[role] = { inv: 0, blackoutMs: role === 'marshal' ? 0 : K.BLACKOUT, edge: 'b', ...oldIn, ...more, pin };
    } else if (!pin) delete s.outputs[role];
    else s.outputs[role] = { inv: 0, ...oldOut, ...(more.inv === undefined ? {} : { inv: more.inv }), pin };
    return n;
  }
  function freePin(l: Layout, pin: string) {
    for (const s of l.slots) {
      for (const r of K.IN_KEYS) if (s.inputs[r]?.pin === pin) delete s.inputs[r];
      for (const r of K.OUT_KEYS) if (s.outputs[r]?.pin === pin) delete s.outputs[r];
    }
  }
  const without = (l: Layout, pin: string): Layout => {
    const n = copy(l);
    freePin(n, pin);
    return n;
  };
  function change(l: Layout, f: (n: Layout) => void): Layout {
    const n = copy(l);
    f(n);
    return n;
  }
  // a ready-made layout: the pins are replaced, the settings of the board stay (but the chips its chain needs)
  const ready = (l: Layout, made: Layout): Layout => ({
    slots: structuredClone(made.slots),
    options: { ...l.options, sr: made.options.sr }
  });

  // The sensors of a stage after its board got other pins: `made` is what its slot gives it now. A beam that was on another slot or another board stays its
  // own and goes along with its pin; one whose pin is gone is given up (the slot of the stage may have that role itself).
  function follow(roles: readonly SF.StageRole[], device: string, from: Layout, to: Layout, slots: readonly number[]): SF.StageRole[] {
    const was = used(from);
    return roles.flatMap(r => {
      if (r.device !== device) return [r];
      const at = was.get(r.input),
        pin = at && isIn(at.role) ? to.slots[at.slot - 1]?.inputs[at.role]?.pin : undefined;
      return !at || slots.includes(at.slot) || !pin ? [] : [{ ...r, input: pin }];
    });
  }

  // A 74HC595 chain of so many chips. Its four wires take pins of the board, and an output needs a chip: what sat there loses its pin (lost: in words).
  function chips(l: Layout, n: number, board: unknown): { layout: Layout; lost: { slot: number; role: Role; pin: string }[] } {
    const layout = change(l, x => (x.options.sr = Math.max(0, Math.min(K.SR_MAX, n)))),
      lost = [...used(l)].filter(([pin, at]) => problem(layout, pin, at.role, board)).map(([pin, at]) => ({ ...at, pin }));
    for (const x of lost) freePin(layout, x.pin);
    return { layout, lost };
  }

  // what differs from the board, one line each
  function changes(from: Layout, to: Layout, stageName: (slot: number) => string): string[] {
    const out: string[] = [];
    to.slots.forEach((s, i) => {
      const was = from.slots[i],
        name = stageName(i + 1);
      for (const r of K.IN_KEYS) {
        const a = was.inputs[r],
          b = s.inputs[r],
          what = `${name} · ${label(to, i + 1, r).toLowerCase()}`;
        if (!a && b) out.push(`${K.pinLabel(b.pin)} is now ${what}`);
        else if (a && !b) out.push(`${what} has no pin any more`);
        else if (a && b && a.pin !== b.pin) out.push(`${what} moves from ${K.pinLabel(a.pin)} to ${K.pinLabel(b.pin)}`);
        else if (a && b) {
          if (a.inv !== b.inv) out.push(`${K.pinLabel(b.pin)} is active ${b.inv ? 'high' : 'low'}`);
          if (a.blackoutMs !== b.blackoutMs) out.push(`${K.pinLabel(b.pin)} has a blackout of ${b.blackoutMs} ms`);
          if (a.edge !== b.edge) out.push(`${K.pinLabel(b.pin)} counts when the beam ${b.edge === 'c' ? 'clears' : 'breaks'}`);
        }
      }
      const moved: OutRole[] = [];
      for (const r of K.OUT_KEYS) {
        const a = was.outputs[r],
          b = s.outputs[r];
        if (!a !== !b || (a && b && (a.pin !== b.pin || a.inv !== b.inv))) moved.push(r);
      }
      const lamps = moved.filter(r => ![/* its own line */ 'power', 'beep'].includes(r));
      if (lamps.length) {
        const pins = lamps.map(r => s.outputs[r]?.pin).filter((p): p is string => !!p);
        out.push(pins.length ? `${span(pins)}: start lights of ${name}` : `The start lights of ${name} have no pins any more`);
      }
      for (const r of ['power', 'beep'] as const) {
        if (!moved.includes(r)) continue;
        const b = s.outputs[r],
          what = `the ${r === 'power' ? 'power relay' : 'beeper'} of ${name}`;
        out.push(
          b
            ? `${K.pinLabel(b.pin)} is now ${what}${b.inv ? ' (on = LOW)' : ''}`
            : `${what[0].toUpperCase() + what.slice(1)} has no pin any more`
        );
      }
      if (was.mb !== s.mb) out.push(`${name}: a marshal press ${s.mb === 'cut' ? 'cuts the power' : 'is only reported'}`);
    });
    const O: Record<SF.RallyBoardOption, (v: number) => string> = {
      glitch: v => `The shortest break that counts is ${v / 1000} ms`,
      debounce: v => `A button counts after ${v} ms`,
      held: v => `A car stands on a beam after ${v} ms`,
      safe: v => (v ? `The safe state comes after ${v / 1000} s` : 'The board has no safe state'),
      sr: v => (v ? `The 74HC595 chain has ${v} ${v === 1 ? 'chip' : 'chips'}` : 'No 74HC595 chain')
    };
    for (const k of Object.keys(O) as SF.RallyBoardOption[]) if (from.options[k] !== to.options[k]) out.push(O[k](to.options[k]));
    return out;
  }

  // ---- the stages of the app on the slots of the board ----
  // a stage's beam as a role of the board, and back
  function boardRole(r: SF.RallyRoleAt): InRole | null {
    if (r.role === 'lap') return r.lane === 2 ? 'lap2' : 'lap1';
    return K.inRole(r.role);
  }
  function stageRole(l: Layout, slot: number, r: InRole): SF.RallyRoleAt {
    if (r !== 'lap1' && r !== 'lap2') return { role: r };
    return l.slots[slot - 1]?.inputs.lap2 ? { role: 'lap', lane: r === 'lap2' ? 2 : 1 } : { role: 'lap' };
  }
  // the inputs of the board for the registry (devices.ts)
  const inputs = (l: Layout): SF.DeviceInput[] =>
    l.slots.flatMap((s, i) =>
      K.IN_KEYS.filter(r => s.inputs[r]).map(r => ({
        id: s.inputs[r]!.pin,
        label: K.pinLabel(s.inputs[r]!.pin),
        ...stageRole(l, i + 1, r),
        group: String(i + 1)
      }))
    );
  // The slot that has a stage: its lights, its power and its max time. The one with most of its beams; beams on another slot only give their passes. A slot
  // that another stage cannot do without (avoid) is left to that one when there is a choice.
  function slotOf(l: Layout, roles: readonly SF.StageRole[], device: string, avoid?: ReadonlySet<number>): number | null {
    const n = new Map<number, number>();
    for (const r of roles) {
      const at = r.device === device ? used(l).get(r.input) : undefined;
      if (at) n.set(at.slot, (n.get(at.slot) || 0) + (r.role === 'marshal' ? 1 : 10));
    }
    const best = [...n].sort((a, b) => b[1] - a[1]);
    return (best.find(([slot, score]) => score >= 10 && !avoid?.has(slot)) || best[0])?.[0] ?? null;
  }
  // The same for a stage with a car on each lane: lane 1's slot and lane 2's, when each lane has its own.
  function slotsOf(
    l: Layout,
    roles: readonly SF.StageRole[],
    device: string,
    avoid?: ReadonlySet<number>
  ): { slot: number; lane2?: number } | null {
    const at = (lane: number) => {
      const r = roles.find(x => x.device === device && x.role === 'lap' && x.lane === lane);
      return r && used(l).get(r.input)?.slot;
    };
    const a = at(1),
      b = at(2);
    if (a && b && a !== b) return { slot: a, lane2: b };
    const slot = slotOf(l, roles, device, avoid);
    return slot ? { slot } : null;
  }
  // a lap line of one lane: what a stage with two cars needs twice
  const oneLane = (l: Layout, slot: number) => !!l.slots[slot - 1]?.inputs.lap1 && !l.slots[slot - 1].inputs.lap2;
  // what times a stage with a car on each lane, when lane 1 is on slot a and lane 2 on slot b: lights and power only when both lanes have them
  function sourceForLanes(l: Layout, a: number, b: number, device: string): Pick<SF.StageSource, 'device' | 'roles' | 'outputs'> {
    const has = [a, b].map(n => outputsOf(l, n)),
      buttons = has[0].marshal && has[1].marshal;
    const of = (slot: number, lane: SF.RallyLane): SF.StageRole[] =>
      (['lap1', 'marshal'] as const).flatMap(r => {
        const p = l.slots[slot - 1].inputs[r];
        if (!p) return [];
        return [
          r === 'marshal'
            ? { role: 'marshal', ...(buttons ? { lane } : {}), device, input: p.pin }
            : { role: 'lap', lane, device, input: p.pin }
        ];
      });
    return {
      device,
      roles: [...of(a, 1), ...of(b, 2)],
      outputs: { lights: has[0].lights && has[1].lights, power: has[0].power && has[1].power, marshal: has[0].marshal || has[1].marshal }
    };
  }
  // what times a stage when it is on this slot
  function sourceFor(l: Layout, slot: number, device: string): Pick<SF.StageSource, 'device' | 'roles' | 'outputs'> {
    const s = l.slots[slot - 1];
    return {
      device,
      roles: K.IN_KEYS.filter(r => s.inputs[r]).map(r => ({ ...stageRole(l, slot, r), device, input: s.inputs[r]!.pin })),
      outputs: outputsOf(l, slot)
    };
  }
  const outputsOf = (l: Layout, slot: number) => {
    const s = l.slots[slot - 1];
    return { lights: !!(s.outputs.red1 || s.outputs.green), power: !!s.outputs.power, marshal: !!s.inputs.marshal };
  };

  // ---- find the sensors: a car rolls through one stage after the other, and each pin that lights is the next role ----
  type FindStage = { slot: number; name: string; roles: InRole[] };
  type Found = { slot: number; role: InRole; pin: string; at: number };
  type Find = {
    stages: FindStage[];
    now: number;
    found: Found[];
    other: { pin: string; slot: number; role: InRole } | null;
    lastAt: number;
  };
  const findStart = (stages: FindStage[], at = 0): Find => ({ stages, now: 0, found: [], other: null, lastAt: at });
  const nextRole = (F: Find): InRole | null => {
    const s = F.stages[F.now];
    return s ? s.roles.find(r => !F.found.some(x => x.slot === s.slot && x.role === r)) || null : null;
  };
  // a pin went to a level; true when it was the next role. A pin that is found already is told, not taken twice
  function findHit(F: Find, pin: string, level: number, at: number, inverted = false): boolean {
    if (level !== (inverted ? 1 : 0)) return false;
    F.lastAt = at;
    const had = F.found.find(x => x.pin === pin),
      s = F.stages[F.now],
      role = nextRole(F);
    F.other = null;
    if (had) {
      if (had.slot !== s?.slot) F.other = { pin, slot: had.slot, role: had.role };
      return false;
    }
    if (!s || !role) return false;
    F.found.push({ slot: s.slot, role, pin, at });
    if (!nextRole(F) && F.now < F.stages.length - 1) F.now++;
    return true;
  }
  function findAgain(F: Find) {
    const s = F.stages[F.now];
    if (!s) return;
    F.found = F.found.filter(x => x.slot !== s.slot);
    F.other = null;
  }
  const findDone = (F: Find) =>
    F.stages.length > 0 && F.stages.every(s => s.roles.every(r => F.found.some(x => x.slot === s.slot && x.role === r)));
  // the pins that were found, in the layout; and which of them came another way round than the layout had
  function findUse(l: Layout, F: Find): Layout {
    let n = copy(l);
    // (first out of the way: two that were swapped must not push each other away)
    for (const x of F.found) freePin(n, x.pin);
    for (const x of F.found) {
      const was = l.slots[x.slot - 1].inputs[x.role];
      n = setRole(n, x.slot, x.role, x.pin, was ? { inv: was.inv, blackoutMs: was.blackoutMs, edge: was.edge } : {});
    }
    return n;
  }
  const findOther = (l: Layout, F: Find): Found[] =>
    F.found.filter(x => {
      const p = l.slots[x.slot - 1]?.inputs[x.role]?.pin;
      return !!p && p !== x.pin;
    });

  const api = { REDS, isIn, label, span, rows, used, chainOwns, free, problem, setRole, without, change, ready, chips, changes, boardRole, stageRole, inputs, slotOf, slotsOf, follow, oneLane, sourceForLanes, sourceFor, outputsOf, findStart, nextRole, findHit, findAgain, findDone, findUse, findOther }; // prettier-ignore
  root.RallyPins = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyPins: typeof RallyPinsLib;
