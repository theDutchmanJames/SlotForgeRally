// The computer voice as a sound (SlotForge Rally): the browser inside the app can only say a sentence on the speaker Windows uses. A sentence for another
// speaker (a stage with a speaker of its own, sound.ts) is made into a sound by the voices of Windows themselves, and played as a sound file is.
// Windows only, with what Windows has: one PowerShell stays open while sentences come and makes them one after the other. '' = not possible (then the
// browser says it, on the speaker Windows uses).
const { spawn } = require('child_process');

// (static text: what is said goes in as data on its input, never into the command. No double quotes: they would end the argument)
const PS = [
  "$ErrorActionPreference='Stop'",
  '[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]',
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  "$task=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|select -First 1",
  '$task=$task.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])',
  '$say=New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer',
  '$all=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices',
  'while($null -ne ($line=[Console]::In.ReadLine())){ $id,$data=$line.Split([char]32); try{ ' +
    '$q=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($data))|ConvertFrom-Json; ' +
    "if($q.voice){ $v=$all|?{$q.voice -eq $_.DisplayName -or $q.voice.StartsWith($_.DisplayName+' ')}|select -First 1; if(!$v){throw 'no such voice'}; $say.Voice=$v } " +
    'else{ $say.Voice=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::DefaultVoice }; ' +
    '$say.Options.SpeakingRate=$q.rate; $say.Options.AudioPitch=$q.pitch; ' +
    '$t=$task.Invoke($null,@($say.SynthesizeTextToStreamAsync($q.text))); $t.Wait(); ' +
    '$in=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($t.Result); $m=New-Object IO.MemoryStream; $in.CopyTo($m); ' +
    "[Console]::Out.WriteLine($id+' '+[Convert]::ToBase64String($m.ToArray())) }catch{ [Console]::Out.WriteLine($id+' ') } }"
].join('; ');

interface Child {
  stdin: { write(s: string): unknown; end(): unknown; on(e: 'error', f: () => void): unknown };
  stdout: { setEncoding(e: 'utf8'): unknown; on(e: 'data', f: (s: string) => void): unknown };
  on(e: 'exit' | 'error', f: () => void): unknown;
  kill(): unknown;
}
const LONGEST = 1000, // letters
  WAIT_MS = 6000,
  IDLE_MS = 10 * 60000;
const num = (v: unknown, or: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or;

function create(o: { platform?: string; start?: () => Child; waitMs?: number } = {}) {
  const start = o.start || (() => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }) as unknown as Child); // prettier-ignore
  let child: Child | null = null,
    count = 0,
    broken = 0,
    idle: ReturnType<typeof setTimeout> | null = null;
  const waiting = new Map<string, (wav: string, answered?: boolean) => void>();
  function gone(c: Child) {
    if (child !== c) return;
    child = null;
    for (const f of [...waiting.values()]) f('');
  }
  function open(): Child {
    const c = start();
    let rest = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', s => {
      const lines = (rest + s).split(/\r?\n/);
      rest = lines.pop()!;
      for (const l of lines) {
        const at = l.indexOf(' ');
        waiting.get(l.slice(0, at))?.(l.slice(at + 1).trim(), true);
      }
    });
    c.stdin.on('error', () => gone(c));
    c.on('error', () => gone(c));
    c.on('exit', () => gone(c));
    return (child = c);
  }
  function stop() {
    const c = child;
    if (idle) clearTimeout(idle);
    child = null;
    c?.kill();
    for (const f of [...waiting.values()]) f('');
  }
  return {
    /** a sentence as the address of a sound, or ''. Without words it only gets the voice ready */
    async say(q: { text?: unknown; voice?: unknown; rate?: unknown; pitch?: unknown } | null): Promise<string> {
      // (a computer on which it does not work is not asked again and again)
      if ((o.platform || process.platform) !== 'win32' || broken >= 3) return '';
      const text = String(q?.text ?? '').slice(0, LONGEST).trim(); // prettier-ignore
      try {
        const c = child || open();
        if (idle) clearTimeout(idle);
        idle = setTimeout(stop, IDLE_MS);
        idle.unref?.();
        if (!text) return '';
        const id = String(++count),
          data = Buffer.from(JSON.stringify({ text, voice: String(q!.voice ?? '').slice(0, 200), rate: num(q!.rate, 1, 0.5, 2), pitch: num(q!.pitch, 1, 0, 2) }), 'utf8').toString('base64'); // prettier-ignore
        const wav = await new Promise<string>(res => {
          const t = setTimeout(() => done(''), o.waitMs ?? WAIT_MS),
            done = (w: string, answered = false) => {
              // (a voice Windows does not have is an answer too)
              broken = answered ? 0 : broken + 1;
              clearTimeout(t);
              waiting.delete(id);
              res(w);
            };
          waiting.set(id, done);
          c.stdin.write(id + ' ' + data + '\n');
        });
        return wav ? 'data:audio/wav;base64,' + wav : '';
      } catch {
        broken++;
        return '';
      }
    },
    stop
  };
}

module.exports = { create, PS };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
