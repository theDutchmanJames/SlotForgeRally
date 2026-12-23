// Audio catalogue extensions and read-only observations. Race rules remain in the engine.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS = {
    fuelLow: [25, 1, 99],
    fuelReset: [50, 2, 100],
    fuelRange: [3, 0.1, 100],
    fuelSamples: [5, 3, 20],
    summaryEvery: [5, 1, 1000],
    summarySeconds: [60, 5, 3600],
    spokenDecimals: [2, 2, 3],
    queueAge: [12, 0, 120]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  const definitions: [string, string, string, string[], string][] = [
    ['fuelrange', 'Fuel Systems', 'Fuel range warning', ['driver', 'fuellaps'], '{driver}, about {fuellaps} laps of fuel remaining.'],
    [
      'fuelfinish',
      'Fuel Systems',
      'Insufficient fuel to finish',
      ['driver', 'fuellaps', 'lapsremaining'],
      '{driver}, about {fuellaps} laps of fuel for {lapsremaining} laps remaining.'
    ],
    [
      'penaltyconsequence',
      'Penalty Systems',
      'Penalty points and consequence',
      ['driver', 'pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'requiredstop', 'consequence'],
      '{driver}, {pointsadded} penalty points added, {pointstotal} in total. {consequence}.'
    ],
    [
      'penaltyupgrade',
      'Penalty Systems',
      'Unserved pit penalty upgraded',
      ['driver', 'requiredstop'],
      '{driver}, your unserved pit penalty is now {requiredstop}.'
    ],
    [
      'redlap',
      'Flags',
      'Red-flag lap excluded',
      ['driver', 'lap', 'reason'],
      '{driver}, lap {lap} is excluded from best laps because of the red flag.'
    ],
    ['restart', 'Flags', 'Restart countdown', [], 'Prepare for the restart countdown.'],
    [
      'tyreunavailable',
      'Tyre Wear Systems',
      'Requested tyre unavailable',
      ['driver', 'requestedtyre'],
      '{driver}, {requestedtyre} tyres are unavailable.'
    ],
    [
      'tyrefallback',
      'Tyre Wear Systems',
      'Fallback tyre fitted',
      ['driver', 'requestedtyre', 'tyre'],
      '{driver}, {tyre} tyres fitted instead of {requestedtyre}.'
    ],
    [
      'mandatorydue',
      'Tyre Wear Systems',
      'Mandatory stop outstanding',
      ['driver', 'stopsremaining', 'requirement'],
      '{driver}, {requirement}.'
    ],
    ['mandatorymet', 'Tyre Wear Systems', 'Mandatory stop requirements met', ['driver'], '{driver}, mandatory stop requirements met.'],
    [
      'mandatorymissed',
      'Tyre Wear Systems',
      'Mandatory stop missed',
      ['driver', 'consequence'],
      '{driver}, mandatory stop requirements were not met. {consequence}.'
    ],
    [
      'weatherdue',
      'Weather Systems',
      'Weather tyre-change deadline',
      ['driver', 'tyre', 'deadline'],
      '{driver}, change tyres within {deadline} laps.'
    ],
    ['reinstated', 'Race control', 'Driver reinstated', ['driver'], '{driver} is reinstated.'],
    ['lapinvalid', 'Race control', 'Lap invalidated', ['driver', 'lap'], '{driver}, lap {lap} is invalid.'],
    ['laprestored', 'Race control', 'Lap validity restored', ['driver', 'lap'], '{driver}, lap {lap} is valid again.'],
    ['resultsfinal', 'Results & championship', 'Results finalised', [], 'The results are now final.'],
    ['resultcorrected', 'Results & championship', 'Classification corrected', [], 'The classification has changed during review.'],
    ['classleader', 'Multi-Class Racing', 'New class leader', ['driver', 'classname'], '{driver} leads {classname}.'],
    ['classwinner', 'Multi-Class Racing', 'Confirmed class winner', ['driver', 'classname'], '{driver} wins {classname}.'],
    ['finalwinner', 'Results & championship', 'Confirmed winner', ['driver'], 'The confirmed winner is {driver}.'],
    [
      'roundpoints',
      'Results & championship',
      'Championship points awarded',
      ['driver', 'roundpoints', 'championshippoints', 'championshipposition'],
      '{driver}, {roundpoints} points this round. {championshippoints} championship points in total.'
    ],
    [
      'champleader',
      'Results & championship',
      'New championship leader',
      ['driver', 'championshippoints'],
      '{driver} leads the championship with {championshippoints} points.'
    ],
    [
      'champwinner',
      'Results & championship',
      'Championship winner',
      ['driver', 'championshippoints'],
      '{driver} wins the championship with {championshippoints} points.'
    ],
    ['heatpoints', 'Results & championship', 'Heat points awarded', ['driver', 'heatpoints'], '{driver}, {heatpoints} heat points.'],
    ['hardwarelost', 'Timing hardware', 'Timing connection lost', ['interface'], '{interface} connection lost. Timing is unavailable.'],
    ['hardwareback', 'Timing hardware', 'Timing connection restored', ['interface'], '{interface} connection restored.'],
    ['laptime', 'Laps & records', 'Selected lap times', ['driver', 'time', 'lap'], '{driver}, lap {lap}, {time}.'],
    [
      'racesummary',
      'Progress & milestones',
      'Driver race summary',
      ['driver', 'lapscompleted', 'position', 'gapleader'],
      '{driver}, {lapscompleted} laps, in {position} place.'
    ],
    [
      'weathersummary',
      'Weather Systems',
      'Conditions on request',
      ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      'Conditions: {weather}. Track {tracktemp}, air {airtemp}, wind {windspeed} from {winddir}.'
    ]
  ];
  const GROUPS = {
    Start: 'Start & session',
    Positions: 'Positions & battles',
    'Race progress': 'Progress & milestones',
    'Gaps and battles': 'Positions & battles',
    'Laps and records': 'Laps & records',
    'Pit and fuel': 'Fuel Systems',
    'Tyre wear': 'Tyre Wear Systems',
    Penalties: 'Penalty Systems',
    Safety: 'Timing hardware',
    Finish: 'Results & championship',
    Weather: 'Weather Systems',
    'Car Failures': 'Damage & failures',
    Damage: 'Damage & failures'
  };
  const TONES = {
    'Fuel Systems': 'fuel',
    'Penalty Systems': 'penalty',
    Flags: 'flags',
    'Tyre Wear Systems': 'tyrewear',
    'Weather Systems': 'weather',
    'Damage & failures': 'damage',
    'Pit stops': 'pits'
  };
  const TITLES = {
    prerace: 'Before the start',
    lightsout: 'Lights out',
    newleader: 'New leader',
    overtake: 'Position gained',
    lapstogo: 'Laps remaining',
    timetogo: 'Minutes remaining',
    distance: 'Race milestones',
    lastlap: 'Leader’s last lap',
    lastlapother: 'Driver’s last lap',
    nextheat: 'Next heat',
    nextfinal: 'Next final',
    lineup: 'Next starting grid',
    heatend: 'Heat finished',
    finalend: 'Final finished',
    closing: 'Closing in',
    battle: 'Close battle',
    lapped: 'Lapped by the leader',
    fastestlap: 'Fastest lap',
    trackrecord: 'Track record',
    personalbest: 'Personal best',
    firstlap: 'First completed lap',
    nearrecord: 'Close to the track record',
    pitin: 'Pit entry',
    pitout: 'Pit exit',
    fuelhalf: 'Half a tank remaining',
    fuellow: 'Low fuel',
    outoffuel: 'Out of fuel',
    refuelled: 'Refuelling complete',
    damagehit: 'Damage received',
    damagelevel: 'Repair required',
    damagecritical: 'Critical damage',
    damagelate: 'Repair overdue',
    repairearly: 'Repair interrupted',
    repaired: 'Repair complete',
    damageout: 'Retired with damage',
    damagedq: 'Disqualified for damage',
    failure: 'Car failure',
    failurecritical: 'Critical failure',
    failurelate: 'Failure repair overdue',
    failureearly: 'Failure repair interrupted',
    failurerepaired: 'Failure repair complete',
    failureout: 'Retired with failure',
    failuredq: 'Disqualified for failure',
    weathercloudy: 'Cloudy conditions',
    weatherwet: 'Rain begins',
    weatherclearing: 'Track drying',
    weatherdry: 'Dry conditions',
    weatherconditions: 'Track conditions',
    tyrechange: 'Weather tyre fitted',
    wrongtyres: 'Wrong tyres overdue',
    tyrepenalty: 'Wrong-tyre penalty',
    tyrelevel: 'Tyre life warning',
    tyreworn: 'Tyres worn out',
    tyrenew: 'Tyre fitting complete',
    tyrelast: 'Last tyre set fitted',
    tyrequeued: 'Next tyres selected',
    tyreearly: 'Tyre change interrupted',
    penalty: 'Penalty points added',
    specialpenalty: 'Special penalty assigned',
    penaltyserved: 'Penalty served',
    penaltyforgiven: 'Penalty cancelled',
    penaltytime: 'Time penalty added',
    disqualified: 'Driver disqualified',
    yellowflag: 'Yellow flag',
    yellowtarget: 'Yellow-flag target',
    yellowfast: 'Too fast under yellow',
    redflag: 'Red flag',
    greenflag: 'Green flag',
    lanecall: 'Driver track call',
    nolap: 'No lap detected',
    trackmatelost: 'Trackmate disconnected',
    trackmateback: 'Trackmate reconnected',
    finished: 'Session finished',
    podium: 'Provisional podium',
    winner: 'Provisional winner'
  };
  const VALUES = {
    classname: ['Racing class', 'GT3'],
    classposition: ['Position within class', 1],
    classpoints: ['Class heat points', 25],
    classgap: ['Gap to class leader', '0.5 seconds'],
    race: ['Race setup name', 'Saturday club night'],
    session: ['Session type', 'race'],
    elapsed: ['Elapsed race time', '5 minutes'],
    remaining: ['Time remaining in a timed session', '2 minutes'],
    lapscompleted: ['Classified laps completed', 12],
    lapsremaining: ['Laps remaining to this car’s limit', 8],
    validlaps: ['Valid non-pit laps available for statistics', 10],
    lastlap: ['Last completed lap time', '7.512'],
    averagelap: ['Average of valid non-pit laps', '7.610'],
    medianlap: ['Median of valid non-pit laps', '7.600'],
    gapleader: ['Time gap to leader; leader says leader', '0.8 seconds'],
    gapbehind: ['Time gap to following car', '1.2 seconds'],
    fuelpercent: ['Fuel remaining as percentage of this car’s tank', 25],
    fuellaps: ['Estimated laps of fuel, based on recent clean laps', '3.2'],
    tyrelife: ['Tyre life remaining, percent', 42],
    tyrelaps: ['Estimated tyre life in laps', '14.2'],
    tyresets: ['Unused sets of current compound', 2],
    penaltyremaining: ['Remaining pit penalty time', '5 seconds'],
    pitstopnumber: ['Current or most recent pit stop number', 2],
    pointsadded: ['Penalty points added by this event', 1],
    pointstotal: ['Current penalty point total', 3],
    penaltytime: ['Total time consequence from penalty points', '5 seconds'],
    penaltylaps: ['Total lap deduction from penalty points', 1],
    requiredstop: ['Required unserved pit penalty', '10 seconds'],
    consequence: ['Actual consequence of this decision', 'A 10-second stop is required'],
    reason: ['Reason for the race-control decision', 'red flag'],
    requestedtyre: ['Requested compound, including custom names', 'Hard'],
    stopsremaining: ['Mandatory stops still required', 1],
    requirement: ['Outstanding mandatory stop or compound requirement', '1 mandatory stop still required'],
    deadline: ['Laps remaining until tyre-change deadline', 2],
    round: ['Championship round number', 2],
    roundpoints: ['Points earned in this championship round', 25],
    championshippoints: ['Championship points after this round', 43],
    championshipposition: ['Position in the championship', 'first'],
    heatpoints: ['Points awarded for the finalised heat', 10],
    interface: ['Selected timing interface', 'Trackmate Interface']
  };
  const GLOBAL = ['track', 'record', 'race', 'session', 'heat', 'heats', 'final', 'elapsed', 'remaining', 'round'];
  const DRIVER = [
    'classname',
    'classposition',
    'classpoints',
    'classgap',
    'driver',
    'name',
    'nickname',
    'callsign',
    'team',
    'car',
    'best',
    'lane',
    'points',
    'fuel',
    'gapahead',
    'position',
    'lapscompleted',
    'lapsremaining',
    'validlaps',
    'lastlap',
    'averagelap',
    'medianlap',
    'gapleader',
    'gapbehind',
    'fuelpercent',
    'fuellaps',
    'tyrelife',
    'tyrelaps',
    'tyresets',
    'penaltyremaining',
    'pitstopnumber',
    'pointstotal'
  ];
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [
    ...new Set([...(c?.vars || []), ...GLOBAL, ...(c?.vars?.includes('driver') ? DRIVER : [])])
  ];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(
        k => allowed.includes(k) && vars && (vars[k] == null || (vars[k] === '' && !['heat', 'final', 'team'].includes(k)))
      )
    };
  };
  const category = (c: SF.AnnouncerCall) =>
    ['pitin', 'pitout', 'refuelled'].includes(c.id)
      ? 'Pit stops'
      : c.id === 'lanecall'
        ? 'Race control'
        : (GROUPS as Record<string, string>)[c.group] || c.group || c.section!;
  const title = (c: SF.AnnouncerCall) =>
    (TITLES as Record<string, string>)[c.id] || (c.id.startsWith('countdown') ? 'Start light ' + (6 - Number(c.id.slice(-1))) : c.label);
  function extend(calls: SF.AnnouncerCall[], vars: Record<string, unknown>, sample: Record<string, unknown>) {
    calls.find(c => c.id === 'penalty')!.vars!.push('pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'reason');
    definitions.forEach(([id, group, label, v, text]) =>
      calls.push({ id, group, label, vars: v, lines: [text], defaultOn: false, added: true })
    );
    Object.entries(VALUES).forEach(([k, [description, value]]) => {
      vars[k] = description;
      sample[k] = value;
    });
  }
  const api = {
    SETTINGS,
    cleanSettings,
    definitions,
    VALUES,
    GLOBAL,
    DRIVER,
    variablesFor,
    inspect,
    category,
    title,
    TONES,
    numeric,
    extend
  };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
