// The Commentary Booth of the audio set editor (2.4.0, SlotForgeRestyle.md "Commentary Booth"): what its buttons do. The speaker it plays on, a sentence to
// hear, the presets as cards, how every driver's name is said (written as it sounds, recorded, or a sound file), and a sample race. The editor's draft, undo
// and save stay in audioedit.js; the words and markup are made by audiobooth.js. Uses the page's globals (Sound, Announcer, audioView, audDrivers, esc).
let audBooth: SF.AudioBoothEditor | null = null; // { box, d, mark, step, redraw }: the editor that is drawn now
let audSample: { stop(): void } | null = null; // the sample race that plays: { stop() }
let audRec: {
  id: string;
  recorder: MediaRecorder;
  stream: MediaStream;
  timer: ReturnType<typeof setTimeout>;
  watch: ReturnType<typeof setInterval>;
} | null = null; // the name that is being recorded
function audioBoothWire(
  box: HTMLElement & { __abWired?: boolean },
  d: SF.AudioStudioDraft,
  mark: () => void,
  step: () => void,
  redraw: () => void
) {
  audBooth = { box, d, mark, step, redraw };
  audioBoothSpeakers(box, d);
  if (box.__abWired) return;
  box.__abWired = true;
  box.addEventListener('click', (ev: Event) => audioBoothClick(ev));
  box.addEventListener('input', (ev: Event) => audioBoothInput(ev));
  box.addEventListener('change', (ev: Event) => audioBoothChange(ev));
}
// the speakers of this computer (their names are shown once the app may use a microphone or has played sound; else "Speaker 1, 2…")
async function audioBoothSpeakers(box: HTMLElement, d: SF.AudioSet) {
  const sel = box.querySelector('[data-ab-sink]'),
    rallyBox = box.querySelector('[data-ab-rally]');
  if (rallyBox && typeof RallyCalls !== 'undefined') rallyBox.innerHTML = RallyCalls.settingsHtml(d, []);
  if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  try {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter(
      x => x.kind === 'audiooutput' && x.deviceId && x.deviceId !== 'default'
    );
    const rally = box.querySelector('[data-ab-rally]');
    if (rally && typeof RallyCalls !== 'undefined')
      rally.innerHTML = RallyCalls.settingsHtml(
        d,
        outs.map((x, i) => ({ id: x.deviceId, label: x.label || 'Speaker ' + (i + 1) }))
      );
    sel.innerHTML =
      '<option value="">The speaker Windows uses</option>' +
      outs
        .map(
          (x, i) =>
            `<option value="${esc(x.deviceId)}"${x.deviceId === d.sink ? ' selected' : ''}>${esc(x.label || 'Speaker ' + (i + 1))}</option>`
        )
        .join('') +
      (d.sink && !outs.some(x => x.deviceId === d.sink)
        ? `<option value="${esc(d.sink)}" selected>A speaker that is not connected now</option>`
        : '');
  } catch (e) {
    /* the list stays with the Windows speaker */
  }
}
// say one sentence with the set's voice (and its names)
function audioBoothSay(d: any, text: string) {
  // any: the set's draft, said with a call made here whose line has no file (SF.AudioLine asks for one)
  Sound.stop();
  Sound.say({ ...d, calls: { prerace: { on: true, lines: [{ text, mode: 'text' }] } } }, 'prerace', {});
}
const audioDriverOf = (id: string) => (typeof audDrivers !== 'undefined' ? audDrivers : []).find(x => x.id === id) || { id, name: '' };
function audioNameSet(id: string, patch: SF.AudioName) {
  const b = audBooth!,
    d = b.d;
  d.names = d.names || {};
  const n = { ...(d.names[id] || {}), name: audioDriverOf(id).name || '', ...patch };
  if (!String(n.say || '').trim()) delete n.say;
  if (!n.file) {
    delete n.file;
    delete n.fileName;
  }
  if (n.say || n.file) d.names[id] = n;
  else delete d.names[id];
}
async function audioBoothClick(ev: Event): Promise<any> {
  // any: what the pressed button gives back (nothing reads it)
  const b = audBooth;
  if (!b) return;
  const t = (ev.target as HTMLElement).closest('button');
  if (!t) return;
  const q = t.dataset,
    d = b.d;
  if (q.audioPreset) {
    const sel = b.box.querySelector('#au-profile'),
      review = b.box.querySelector('[data-audio-profile="preview"]');
    if (sel && review) {
      sel.value = q.audioPreset;
      review.click();
      b.box.querySelector('#au-profile-preview')?.scrollIntoView({ block: 'nearest' });
    }
    return;
  }
  if (q.abHear !== undefined) return audioBoothSay(d, (b.box.querySelector('#au-try') || {}).value || 'Welcome to SlotForge.');
  if (q.abSample !== undefined) return audioSampleRace(b.box, d);
  if (q.abSampleStop !== undefined) {
    if (audSample) audSample.stop();
    return;
  }
  if (q.namePlay) return audioBoothSay(d, AudioBooth.spoken(d.names, q.namePlay, audioDriverOf(q.namePlay).name || ''));
  if (q.nameClear) {
    audioNameSet(q.nameClear, { file: '' });
    b.step();
    return audioSelect(b.box, d);
  }
  if (q.nameRecord) return audioRecordName(q.nameRecord);
}
function audioBoothInput(ev: Event) {
  const b = audBooth,
    t = ev.target as HTMLInputElement;
  if (!b) return;
  if (t.id === 'au-try') audioView.tryText = t.value;
  if (t.dataset && t.dataset.nameSay) {
    audioNameSet(t.dataset.nameSay, { say: t.value });
    b.mark();
  }
}
function audioBoothChange(ev: Event): any {
  // any: Dialog.alert's answer for a file that is too big, else nothing (nobody reads it)
  const b = audBooth,
    t = ev.target as HTMLInputElement;
  if (!b) return;
  if (typeof RallyCalls !== 'undefined' && RallyCalls.change(b.d, t)) {
    b.step();
    return;
  }
  if (t.dataset && t.dataset.abSink !== undefined) {
    b.d.sink = t.value;
    Sound.sink(t.value);
    b.step();
    return;
  }
  if (t.dataset && t.dataset.nameFile && t.files && t.files[0]) {
    const f = t.files[0],
      id = t.dataset.nameFile;
    if (f.size > Sound.MAX_FILE) return Dialog.alert(`That file is too big (${(f.size / 1e6).toFixed(1)} MB).`);
    const rd = new FileReader();
    rd.onload = () => {
      if (audBooth !== b || typeof audEd === 'undefined' || !audEd || audEd.draft !== b.d) return; // (2.4.0 review: the editor was left meanwhile)
      audioNameSet(id, { file: String(rd.result), fileName: f.name });
      b.step();
      audioSelect(b.box, b.d);
    };
    rd.readAsDataURL(f);
  }
}
// record a name with the microphone: Record starts it, the same button (Stop) ends it; at most 4 seconds. The app may use the microphone only for this
// (mic-permission.ts); it is off again the moment the recording ends or the names are left.
const AUDIO_FILE_INSTEAD = 'or choose a sound file of the name instead (File…).';
let audMicWait = false; // Record was pressed and the microphone is not on yet
// the Record button of a name as it is on the page now, if it can be seen
function audioRecordButton(b: SF.AudioBoothEditor, id: string): HTMLElement | null {
  if (audBooth !== b || typeof audEd === 'undefined' || !audEd || audEd.draft !== b.d) return null;
  const el = [...b.box.querySelectorAll<HTMLElement>('[data-name-record]')].find(x => x.dataset.nameRecord === id);
  return el && el.getClientRects().length ? el : null;
}
function audioRecordStop() {
  const rec = audRec;
  if (!rec) return;
  audRec = null;
  clearTimeout(rec.timer);
  clearInterval(rec.watch);
  if (rec.recorder.state !== 'inactive') rec.recorder.stop();
  rec.stream.getTracks().forEach(tr => tr.stop()); // (what was recorded so far still comes)
}
async function audioRecordName(id: string): Promise<any> {
  // any: Dialog.alert's answer when it cannot record, else nothing
  if (audMicWait) return;
  if (audRec) {
    const same = audRec.id === id;
    audioRecordStop();
    if (same) return;
  }
  const booth = audBooth; // (2.4.0 review) the editor the name is recorded for: another set opened meanwhile does not get it
  if (!booth) return;
  if (
    !api.micOpen ||
    !api.micClose ||
    !navigator.mediaDevices ||
    !navigator.mediaDevices.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  )
    return Dialog.alert('This computer cannot record here. Choose a sound file of the name instead (File…).');
  let stream: MediaStream | null = null,
    recorder: MediaRecorder;
  audMicWait = true;
  try {
    const may = await api.micOpen();
    if (!may.ok) throw new DOMException('', 'NotAllowedError');
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!audioRecordButton(booth, id)) return stream.getTracks().forEach(tr => tr.stop()); // (the names were left meanwhile)
    recorder = new MediaRecorder(stream);
    recorder.start();
  } catch (e) {
    stream?.getTracks().forEach(tr => tr.stop());
    const name = (e as Error)?.name;
    return Dialog.alert(
      name === 'NotFoundError'
        ? 'No microphone was found. Connect one, ' + AUDIO_FILE_INSTEAD
        : name === 'NotAllowedError'
          ? 'SlotForge Rally may not use the microphone. Allow it in the privacy settings of this computer, ' + AUDIO_FILE_INSTEAD
          : 'The microphone could not be used. Close other programs that use it, ' + AUDIO_FILE_INSTEAD
    );
  } finally {
    audMicWait = false;
    api.micClose().catch(() => {}); // (the turn also ends by itself)
  }
  const parts: Blob[] = [],
    type = recorder.mimeType || 'audio/webm';
  const show = () => {
    const btn = audioRecordButton(booth, id);
    if (btn && !btn.classList.contains('rec-on')) {
      btn.textContent = '■ Stop';
      btn.classList.add('rec-on');
    }
    return !!btn;
  };
  recorder.ondataavailable = e => e.data && e.data.size && parts.push(e.data);
  recorder.onstop = () => {
    if (audRec && audRec.recorder === recorder) audioRecordStop(); // (the microphone was unplugged)
    const blob = new Blob(parts, { type });
    const same = () => audBooth === booth && typeof audEd !== 'undefined' && audEd && audEd.draft === booth.d;
    if (!same()) return;
    if (!blob.size) return audioSelect(booth.box, booth.d);
    const rd = new FileReader();
    rd.onload = () => {
      if (!same()) return;
      audioNameSet(id, { file: String(rd.result), fileName: 'Recorded name' });
      booth.step();
      audioSelect(booth.box, booth.d);
    };
    rd.readAsDataURL(blob);
  };
  audRec = {
    id,
    recorder,
    stream,
    timer: setTimeout(audioRecordStop, 4000),
    watch: setInterval(() => show() || audioRecordStop(), 150) // (the names were left, or drawn again)
  };
  show();
}
// the sample race: the set from the start to the winner, one call after the other, with what was said
function audioSampleRace(box: HTMLElement, d: SF.AudioSet) {
  if (audSample) audSample.stop();
  const el = box.querySelector('[data-ab-samplebox]');
  if (!el) return;
  const drivers = (typeof audDrivers !== 'undefined' ? audDrivers : []).filter(x => x.driverType !== 'virtual').slice(0, 4),
    steps = AudioBooth.sampleRace(drivers, { names: d.names || {} }),
    said: Record<string, unknown> = {};
  let i = 0,
    stopped = false,
    timer = 0;
  const draw = () => {
    el.hidden = false;
    el.innerHTML = `<div class="ab-h"><h3>${typeof RallyCalls !== 'undefined' ? 'Sample rally' : 'Sample race'}${stopped ? '' : ' · playing'}</h3><span>${esc(drivers.map(x => x.name).join(', ') || 'Alex, Sam, Kim and Jo')} · your voice and sounds</span></div><div class="ab-prog"><i style="width:${Math.round((100 * i) / steps.length)}%"></i></div>${AudioBooth.sampleHtml(
      steps,
      0,
      said,
      {
        foot: `<div class="ab-sfoot">${stopped ? '<button type="button" class="btn" data-ab-sample>Play it again</button>' : '<button type="button" class="btn" data-ab-sample-stop>Stop</button>'}</div>`
      }
    )}`;
  };
  const next = () => {
    if (stopped) return;
    if (i >= steps.length) {
      stopped = true;
      audSample = null;
      return draw();
    }
    const s = steps[i];
    const owner =
      steps
        .slice(0, i + 1)
        .reverse()
        .find(x => x.title) || s; // (the countdown is one row: Start lights)
    said[owner.id] = 'now';
    const what = Sound.say(d, s.id, s.vars, Math.random, () => {
      if (stopped) return;
      said[owner.id] = true;
      i++;
      draw();
      timer = setTimeout(next, s.id.startsWith('countdown') ? 250 : 700);
    });
    if (!what) {
      if (owner === s) owner.off = true;
      said[owner.id] = owner.off ? '' : said[owner.id];
      i++;
      draw();
      timer = setTimeout(next, 150);
      return;
    }
    if (owner === s) s.text = AudioBooth.plainText(what.text || ((what as SF.SoundWhat).file ? 'a sound file' : ''), d.names);
    else owner.text = (owner.text ? owner.text + ' · ' : '') + AudioBooth.plainText(what.text || '', d.names);
    draw();
  };
  audSample = {
    stop() {
      stopped = true;
      clearTimeout(timer);
      Sound.stop();
      audSample = null;
      draw();
    }
  };
  Sound.stop();
  draw();
  el.scrollIntoView({ block: 'nearest' });
  next();
}
// keep the place when the editor is drawn again: where it was scrolled to, and the field that had the cursor
function audioKeepPlace(draw: () => void) {
  const sc = document.getElementById('view') || document.scrollingElement,
    top = sc ? sc.scrollTop : 0,
    a = document.activeElement as HTMLInputElement | null,
    key = a && (a.id || (a.dataset && (a.dataset.text || a.dataset.nameSay))),
    at = a && typeof a.selectionStart === 'number' ? a.selectionStart : null;
  draw();
  if (sc) sc.scrollTop = top;
  if (key) {
    const el =
      document.getElementById(key) || document.querySelector(`[data-text="${CSS.escape(key)}"],[data-name-say="${CSS.escape(key)}"]`);
    if (el && el !== document.activeElement) {
      el.focus({ preventScroll: true });
      if (at !== null && el.setSelectionRange) el.setSelectionRange(at, at);
    }
  }
}
