// The voice of the app: the calls it can say (with the words each one can use), the sounds beside them, and how a time, a gap or a place is said.
// When each call is said is in rallycalls.js. Nothing here plays sound (sound.js).
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  type Call = { id: string; group: string; label: string; vars: string[]; lines: string[]; defaultOn: boolean };
  const CAR = ['stage', 'stagename', 'no', 'driver', 'name', 'nickname', 'team', 'car', 'class'],
    STAGE = ['stage', 'stagename', 'group'],
    TIME = [...CAR, 'time', 'position', 'classposition', 'gap'];
  const c = (id: string, group: string, label: string, vars: string[], lines: string[], defaultOn = true): Call => ({ id, group, label, vars, lines, defaultOn }); // prettier-ignore
  const START = 'Rally: car and start',
    RUN = 'Rally: on the stage',
    RESULT = 'Rally: stage result',
    HALL = 'Rally: standings and groups',
    END = 'Rally: results',
    GAME = 'Rally: game systems';
  /** every call: when it is said, the values its sentences can use, and its ready-made sentences */
  const CALLS: Call[] = [
    c('rcall', START, 'A car is called to the line', CAR, ['Car {no}, {driver}, to the line of stage {stage}, {stagename}.', 'Stage {stage}, {stagename}: car {no}, {driver}, please.']), // prettier-ignore
    c('rcallagain', START, 'The car is called again', CAR, ['Last call for car {no}, {driver}: stage {stage}, {stagename}.']),
    c('rnext', START, 'The car after it may get ready', CAR, ['Car {no}, {driver}, get ready for stage {stage}.'], false),
    c('rpractice', START, 'The practice laps begin', CAR, ['Car {no}, practice.'], false),
    c('rready', START, 'The practice laps are done, the car stands ready', CAR, ['Car {no} is ready.'], false),
    c('rgo', START, 'Green: the car may go', CAR, ['Go!'], false),
    c('rjump', START, 'A jump start', CAR, ['Jump start, car {no}.']),
    c('rsplit', RUN, 'A split or a lap, with the gap to the best', [...CAR, 'split', 'gap'], ['{split}: {gap}.'], false),
    c('rlastlap', RUN, 'The last lap of the run', CAR, ['Last lap for {driver}.'], false),
    c('rmaxwarn', RUN, 'The max time is near', [...CAR, 'seconds'], ['{driver}, {seconds} seconds left.']),
    c('rmaxtime', RUN, 'The max time is reached', CAR, ['Max time for car {no}, {driver}.']),
    c('rdnf', RUN, 'The car does not finish', CAR, ['Car {no}, {driver}, does not finish this stage.']),
    c('rrerun', RUN, 'The run is void: the car runs again', CAR, ['Car {no} runs the stage again.']),
    c('rmarshal', RUN, 'The marshal stopped the car', CAR, ['The marshal has stopped the car.'], false),
    c('rtime', RESULT, 'A stage time with its place', TIME, ['{driver}, {time}, place {position}.', 'Car {no} {time}, place {position} on the stage.']), // prettier-ignore
    c('rclassbest', RESULT, 'Fastest in class', TIME, ['{driver}, {time}, fastest in {class}.']),
    c('rpb', RESULT, 'A personal best', TIME, ['{driver}, {time}, a personal best.']),
    c('rstagebest', RESULT, 'The best time of the event on the stage', TIME, ['Stage best for {driver}: {time}.', '{driver} is fastest on this stage: {time}.']), // prettier-ignore
    c('rrecord', RESULT, 'A stage record', TIME, ['A new stage record! {driver}, {time}.']),
    c('rcorrected', RESULT, 'A time was corrected', TIME, ['Correction: car {no}, {driver}, {time}.'], false),
    c('rleader', HALL, 'A new leader of the rally', ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'], ['{driver} leads the rally, {gap} ahead.', 'New leader: {driver}.']), // prettier-ignore
    c('rclassleader', HALL, 'A new leader of a class', ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'], ['{driver} leads {class}.'], false), // prettier-ignore
    c('rstandings', HALL, 'The standings (the Announce button)', ['standings'], ['{standings}']),
    c('rslot', HALL, 'The groups go to their next stage', ['slot', 'groups'], ['Slot {slot}. {groups}.']),
    c('rlate', HALL, 'A group is late', [...STAGE, 'minutes'], ['Group {group} is {minutes} minutes late on stage {stage}.'], false),
    c('rclosed', HALL, 'A stage is closed', STAGE, ['Stage {stage}, {stagename}, is closed.']),
    c('rdone', END, 'All runs are done, the results are provisional', ['event'], ['All stages are run. The results are provisional.']),
    c('rfinal', END, 'The results are final, with the winner', ['event', 'driver', 'name', 'nickname', 'car', 'class', 'total'], ['The results are final. {driver} wins {event}.']), // prettier-ignore
    c('rpodium', END, 'The first three', ['first', 'second', 'third'], ['Third, {third}. Second, {second}. And the winner, {first}!']),
    c('rclasswinner', END, 'The winner of each class', ['driver', 'name', 'nickname', 'car', 'class', 'total'], ['{class}: {driver}.']),
    c('rpuncture', GAME, 'A car had a puncture', CAR, ['Puncture for car {no}!', '{driver} had a puncture.']),
    c('rbroken', GAME, 'A part broke: the car is out', [...CAR, 'part'], ['Car {no}, {driver}, is out with a broken {part}.']),
    c('rdamage', GAME, 'A car has new damage', [...CAR, 'part'], ['Damage to the {part} of car {no}.'], false),
    c('rdry', GAME, 'A car ran out of fuel', CAR, ['Car {no}, {driver}, has run out of fuel.']),
    c('rservice', GAME, 'A car goes into service', CAR, ['Car {no} into service.'], false),
    c('rservicelate', GAME, 'A car comes out of service late', [...CAR, 'minutes'], ['Car {no} out of service, {minutes} minutes late.']),
    c(
      'rweather',
      GAME,
      'The weather on a stage changed',
      ['stage', 'stagename', 'weather'],
      ['{weather} on stage {stage}, {stagename}.'],
      false
    ),
    c('rforecast', GAME, 'Other weather is coming', ['stage', 'stagename', 'weather'], ['{weather} is coming on stage {stage}.']),
    c('rboardlost', 'Timing hardware', 'A timing board is lost', ['stages'], ['The timing of stage {stages} is lost.']),
    c('rboardback', 'Timing hardware', 'A timing board is back', ['stages'], ['The timing of stage {stages} is back.'])
  ];
  // The ambient sounds: sound files the user brings, that play when their moment of the rally comes (on), next to the spoken calls. The moments are those of
  // rallycalls.ts (its sounds): every sound of this list has one that really comes. stop: the moments that end it; loop: it plays until then, with a fade in and a fade out.
  // They are not calls: they have no sentences and are silent until a sound file is added. vars: ['driver']: the moment is about one car, so the sound can have
  // the conditions of a line. opts: what can be set besides the volume and the delay (who: the leader only; cut: stop it at its stop moment; fade).
  // cool: the moment can come often, so the sound can have "not again within".
  const AMBIENT_GROUP = 'Ambient Rally Sounds';
  type Ambient = { id: string; section: string; label: string; on: string[]; stop?: string[]; vars: string[]; opts?: string[]; loop?: boolean; cool?: boolean }; // prettier-ignore
  const AMBIENT: Ambient[] = [
    { id: 'ambprerace', section: 'The start', label: 'A car is called to the line (its engine starts)', on: ['called'], vars: ['driver'] },
    { id: 'ambbeep', section: 'The start', label: 'The start lights begin to count (a beep)', on: ['lights'], vars: ['driver'] },
    { id: 'amblightsout', section: 'The start', label: 'Green, the car goes (the engine roars)', on: ['green'], vars: ['driver'] },
    {
      id: 'ambpass',
      section: 'On the stage',
      label: 'A car passes a split, or starts another lap',
      on: ['split'],
      vars: ['driver'],
      opts: ['who'],
      cool: true
    },
    {
      id: 'amblastlap',
      section: 'On the stage',
      label: 'A car starts the last lap of its run (the bell)',
      on: ['lastlap'],
      vars: ['driver']
    },
    {
      id: 'ambfinish',
      section: 'On the stage',
      label: 'A car finishes its stage (the finish horn, the crowd)',
      on: ['finish'],
      vars: ['driver']
    },
    { id: 'ambred', section: 'On the stage', label: 'The marshal stops a car (a siren)', on: ['marshal'], vars: ['driver'] },
    {
      id: 'ambfastest',
      section: 'The crowd',
      label: 'The best time on a stage, or a stage record (applause)',
      on: ['best'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambleader',
      section: 'The crowd',
      label: 'A new leader of the rally (the crowd roars)',
      on: ['leader'],
      vars: ['driver'],
      cool: true
    },
    { id: 'ambpitin', section: 'Service', label: 'A car goes into service (braking, tyre squeal)', on: ['service'], vars: ['driver'] },
    {
      id: 'ambpitwork',
      section: 'Service',
      label: 'The crew at work, until the car leaves service (wheel guns, fuel, tools)',
      on: ['service'],
      stop: ['serviceend'],
      vars: ['driver'],
      opts: ['cut']
    },
    {
      id: 'ambrefuel',
      section: 'Service',
      label: 'A car leaves service with more fuel (the pump stops, the fuel cap)',
      on: ['refuelled'],
      vars: ['driver']
    },
    {
      id: 'ambtyres',
      section: 'Service',
      label: 'A car leaves service on other tyres (the last wheel nut)',
      on: ['tyres'],
      vars: ['driver']
    },
    { id: 'ambrepair', section: 'Service', label: 'A car leaves service repaired (a tool put down)', on: ['repaired'], vars: ['driver'] },
    { id: 'ambpitout', section: 'Service', label: 'A car leaves service (pulls away)', on: ['serviceend'], vars: ['driver'] },
    { id: 'ambnextheat', section: 'The rally', label: 'The groups go to their next stage (the slot horn)', on: ['slot'], vars: [] },
    {
      id: 'ambend',
      section: 'The rally',
      label: 'The last run is in: the end of the rally (a long horn, the crowd)',
      on: ['over'],
      vars: []
    },
    { id: 'ambwinner', section: 'The rally', label: 'The results are final: the winner (a fanfare)', on: ['winner'], vars: ['driver'] },
    { id: 'ambpodium', section: 'The rally', label: 'The results are final: the first three (applause)', on: ['podium'], vars: [] },
    { id: 'ambpenalty', section: 'Trouble', label: 'A jump start (a short buzzer)', on: ['jump'], vars: ['driver'], cool: true },
    {
      id: 'ambdamagehit',
      section: 'Trouble',
      label: 'A car has new damage (a crash, a crunch)',
      on: ['damage'],
      vars: ['driver'],
      cool: true
    },
    { id: 'ambfailure', section: 'Trouble', label: 'A car has a puncture (a bang, a hiss)', on: ['puncture'], vars: ['driver'] },
    { id: 'ambnofuel', section: 'Trouble', label: 'A car runs out of fuel (the engine splutters and dies)', on: ['dry'], vars: ['driver'] },
    {
      id: 'ambout',
      section: 'Trouble',
      label: 'A car does not finish its stage: stopped, broken, or at the max time (a long horn)',
      on: ['out'],
      vars: ['driver']
    },
    {
      id: 'ambparaddock',
      section: 'Background sounds',
      label: 'The service park: while no car is on a stage (a murmuring crowd)',
      on: ['quiet'],
      stop: ['underway', 'final'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambcrowd',
      section: 'Background sounds',
      label: 'The crowd: while at least one car is on a stage (a murmuring crowd)',
      on: ['underway'],
      stop: ['quiet', 'final'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    { id: 'ambthunder', section: 'Weather', label: 'It starts to rain on a stage (a clap of thunder)', on: ['rain'], vars: [] },
    {
      id: 'ambrain',
      section: 'Weather',
      label: 'Rain, for as long as it rains on one of the stages (needs the weather of the rally)',
      on: ['wet'],
      stop: ['notwet', 'final'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambdry',
      section: 'Weather',
      label: 'Dry weather, for as long as every stage is dry (birds, a light breeze; needs the weather of the rally)',
      on: ['dryall'],
      stop: ['notdry', 'final'],
      vars: [],
      loop: true,
      opts: ['fade']
    }
  ];
  // the values a sentence can use, in the order they are shown: what each says, and an example
  const VALUES: Record<string, [string, string | number]> = {
    driver: ['The driver, as the set says (name, nickname or callsign)', 'Alex'],
    name: ["The driver's name", 'Alex'],
    nickname: ["The driver's nickname", 'Speedy'],
    callsign: ["The driver's callsign", 'ALX'],
    team: ['The team of the car (empty when it has none)', 'Red Racers'],
    car: ['The slot car', 'Porsche 956'],
    time: ['The stage time, as spoken', '35.12'],
    position: ['The place on the stage', 2],
    classposition: ['The place in the class on the stage', 1],
    gap: ['The gap, as spoken: to the best time on the stage, or how far the leader is ahead', '0.8 seconds'],
    stage: ['The number of the stage', 3],
    stagename: ['The name of the stage', 'Twin Ridge'],
    no: ['The car number', 12],
    split: ['The split or lap that was passed', 'Split 2'],
    seconds: ['Seconds left until the max time', 20],
    standings: ['The first three with their gaps, as a sentence', 'Leader, car 3, Pieter Jansen. Car 7, Lotte Visser, 0.71 behind'],
    slot: ['The rotation slot', 4],
    groups: ['Which group goes to which stage', 'Group A to stage 4, Snow Pass. Group B to stage 5, Harbour Sprint'],
    minutes: ['Minutes late', 4],
    event: ['The name of the event', 'Winter Stages'],
    total: ['The total time of the rally', '1 minute 59.79'],
    first: ['The winner', 'Pieter Jansen'],
    second: ['The second', 'Lotte Visser'],
    third: ['The third', 'Jeroen Bakker'],
    group: ['The group', 'B'],
    class: ['The class', 'Modern'],
    part: ['The part of the car', 'gearbox'],
    weather: ['The weather, as a word', 'Rain'],
    stages: ['The stages of the timing board', '1 and 2']
  };
  const VARS: Record<string, string> = Object.fromEntries(Object.entries(VALUES).map(([k, v]) => [k, v[0]])),
    SAMPLE: Record<string, string> = Object.fromEntries(Object.entries(VALUES).map(([k, v]) => [k, String(v[1])]));
  // a time as it is spoken: 5.12 (two decimals), or 1 minute 5.12
  function speakTime(ms: number, decimals = 2) {
    if (!Number.isFinite(ms)) return '';
    if (Number(decimals) === 3) {
      const n = Math.round(ms),
        m = Math.floor(n / 60000),
        rest = ((n % 60000) / 1000).toFixed(3);
      return m ? `${m} minute${m === 1 ? '' : 's'} ${rest}` : rest;
    }
    const cs = Math.round(ms / 10);
    if (cs < 6000) return (cs / 100).toFixed(2); // (hundredths first: 59.999 is 1 minute, not "60.00")
    const m = Math.floor(cs / 6000),
      rest = (cs - m * 6000) / 100;
    return `${m} minute${m === 1 ? '' : 's'}${rest === 0 ? '' : ' ' + rest.toFixed(2)}`;
  }
  // a gap as it is spoken: 0.8 seconds, 1 second, 12 seconds
  function speakGap(ms: number) {
    if (!Number.isFinite(ms)) return '';
    const s = ms / 1000;
    if (s >= 9.95) return `${Math.round(s)} seconds`;
    const t = Math.round(s * 10) / 10;
    if (t === 0 && ms > 0) return 'less than a tenth of a second';
    return t === 1 ? '1 second' : Number.isInteger(t) ? `${t} seconds` : `${t.toFixed(1)} seconds`;
  }
  // which conditions the sentences of a call can have: the driver the call is about, his position, the time (calls that say one), the gap to the car in front
  const conditionsOf = (call: { vars?: string[] } | null | undefined) => {
    const v = (call && call.vars) || [],
      driver = v.includes('driver');
    return { driver, top: driver, time: v.includes('time'), gap: driver };
  };
  // a line with its placeholders filled in; an unknown placeholder is left out
  const fill = (text: string, vars: Record<string, unknown> | null | undefined) =>
    String(text ?? '')
      .replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''))
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim();

  const api = {
    catalogue: AC,
    CALLS,
    AMBIENT,
    AMBIENT_GROUP,
    VARS,
    SAMPLE,
    conditionsOf,
    speakTime,
    speakGap,
    fill
  };
  root.Announcer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Announcer: typeof AnnouncerLib;
