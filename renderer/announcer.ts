// The voice of the app: the calls it can say (with the words each one can use), the sounds beside them, and how a time, a gap or a place is said.
// When each call is said is in rallycalls.js. Nothing here plays sound (sound.js).
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  type Call = { id: string; group: string; label: string; vars: string[]; lines: string[]; rank: Rank; defaultOn: boolean };
  /** who goes first: 1 right away, 2 must be heard, 3 news, 4 an extra for when it is quiet (sound.ts say) */
  type Rank = 1 | 2 | 3 | 4;
  const CAR = ['stage', 'stagename', 'no', 'driver', 'name', 'nickname', 'team', 'car', 'class'],
    STAGE = ['stage', 'stagename', 'group'],
    TIME = [...CAR, 'time', 'position', 'classposition', 'gap'];
  const c = (id: string, group: string, label: string, vars: string[], lines: string[], rank: Rank, defaultOn = true): Call => ({ id, group, label, vars, lines, rank, defaultOn }); // prettier-ignore
  const START = 'Rally: car and start',
    RUN = 'Rally: on the stage',
    RESULT = 'Rally: stage result',
    HALL = 'Rally: standings and groups',
    END = 'Rally: results',
    GAME = 'Rally: game systems',
    PRACTICE = 'Rally: practice',
    HARDWARE = 'Timing hardware',
    WHO = ['no', 'driver', 'name', 'nickname', 'team', 'car', 'class'];
  /** every call: when it is said, the values its sentences can use, and its ready-made sentences */
  const CALLS: Call[] = [
    c(
      'rcall',
      START,
      'A car is called to the line',
      CAR,
      [
        'Car {no}, {driver}, to stage {stage}.',
        'Stage {stage}: car {no}, {driver}, to the line.',
        '{driver}, you are up on stage {stage}. Car {no}, please.'
      ],
      2
    ),
    c(
      'rcallagain',
      START,
      'The car is called again',
      CAR,
      [
        'Last call for car {no}, {driver}: stage {stage}.',
        '{driver}, we are waiting for you on stage {stage}.',
        'Where is car {no}? {driver}, to stage {stage}, please.'
      ],
      2
    ),
    c(
      'rnext',
      START,
      'The car after it may get ready',
      CAR,
      ['{driver}, get ready for stage {stage}.', 'Next on stage {stage}: car {no}, {driver}.'],
      4,
      false
    ),
    c('rpractice', START, 'The practice laps begin', CAR, ['Car {no}, practice.', '{driver}, you can practise now.'], 4, false),
    c(
      'rready',
      START,
      'The practice laps are done, the car stands ready',
      CAR,
      ['Car {no} is ready.', '{driver} is ready to start.'],
      4,
      false
    ),
    c('rgo', START, 'Green: the car may go', CAR, ['Go!', 'Green!', 'Go, go, go!'], 1, false),
    c('rjump', START, 'A jump start', CAR, ['Jump start, car {no}.', 'Too early, {driver}!', 'That was a jump start by {driver}.'], 1),
    c(
      'rjumppen',
      START,
      'A jump start with a penalty',
      [...CAR, 'seconds'],
      ['Another jump start by {driver}. That costs {seconds} seconds.', 'Jump start again, car {no}: {seconds} seconds penalty.'],
      2
    ),
    c(
      'rnodepart',
      START,
      'Green, but the car stands still',
      CAR,
      ['{driver}, the light is green!', 'It is green, car {no}. You can go!'],
      1
    ),
    c(
      'rbeamheld',
      START,
      'The start beam is covered',
      CAR,
      ['Something is in the start beam. Please check it.', 'The start beam is blocked. Is the car too far forward?'],
      1
    ),
    c(
      'rnogreen',
      START,
      'No green light',
      CAR,
      ['The start lights did not work. Please wait.', 'Hold on, {driver}. There was no green light.'],
      1
    ),
    c(
      'rfirstcar',
      START,
      'The rally has started',
      ['event'],
      ['The first car is on its way. Good luck, everyone!', 'And the rally has started!'],
      3
    ),
    c(
      'rsplit',
      RUN,
      'A split or a lap, with the gap to the best',
      [...CAR, 'split', 'gap'],
      ['{driver}, {split}: {gap}.', '{gap} at {split} for {driver}.'],
      4,
      false
    ),
    c('rlastlap', RUN, 'The last lap of the run', CAR, ['Last lap for {driver}.', '{driver} starts the last lap.'], 4, false),
    c(
      'ronpace',
      RUN,
      'On the way to the best time',
      [...CAR, 'split'],
      ['{driver} is on the way to the best time!', 'Watch {driver}: the fastest so far at {split}!'],
      4
    ),
    c(
      'rmaxwarn',
      RUN,
      'The max time is near',
      [...CAR, 'seconds'],
      ['{driver}, {seconds} seconds left.', '{seconds} seconds to go, {driver}.'],
      1
    ),
    c(
      'rmaxtime',
      RUN,
      'The max time is reached',
      CAR,
      ['Max time for car {no}, {driver}.', 'Time is up for {driver}.', '{driver} gets the max time.'],
      2
    ),
    c(
      'rdnf',
      RUN,
      'The car does not finish',
      CAR,
      ['Car {no}, {driver}, does not finish this stage.', '{driver} is out of this stage.'],
      2
    ),
    c(
      'rrerun',
      RUN,
      'The run is void: the car runs again',
      CAR,
      ['Car {no} runs the stage again.', '{driver} may run this stage again.', 'A new run for {driver}.'],
      2
    ),
    c('rmarshal', RUN, 'The marshal stopped the car', CAR, ['The marshal has stopped the car.', 'Stopped by the marshal. Please wait.'], 1),
    c('rmarshalgo', RUN, 'The car may go on', CAR, ['You can go on, {driver}.', 'The power is back on. Go, {driver}!'], 1),
    c(
      'rfirsttime',
      RESULT,
      'The first time on a stage',
      [...CAR, 'time'],
      ['{driver} sets the first time: {time}.', 'The time to beat is {time}, by {driver}.', '{time} for {driver}. Who can beat that?'],
      3
    ),
    c(
      'rtime',
      RESULT,
      'A stage time with its place',
      TIME,
      ['{driver}: {time}, place {position}.', '{time} for {driver}. That is place {position}.', 'Car {no}: {time}, place {position}.'],
      4
    ),
    c(
      'rclassbest',
      RESULT,
      'Fastest in class',
      TIME,
      ['{driver} is fastest in {class}: {time}.', 'Best in {class}: {driver}, {time}.', '{time} for {driver}. The fastest in {class}!'],
      3
    ),
    c(
      'rpb',
      RESULT,
      'A personal best',
      TIME,
      ['A personal best for {driver}: {time}.', '{driver} has never been faster here: {time}.', '{driver} improves to {time}.'],
      4
    ),
    c(
      'rstagebest',
      RESULT,
      'The best time of the event on the stage',
      TIME,
      ['{driver} is fastest on this stage: {time}!', 'A new best time: {time}, by {driver}!', '{time}! {driver} goes to the top.'],
      3
    ),
    c(
      'rrecord',
      RESULT,
      'A stage record',
      TIME,
      ['A new stage record! {driver}, {time}!', '{driver} breaks the stage record: {time}!', '{time}! That is a new record for {driver}!'],
      2
    ),
    c(
      'rclassrecord',
      RESULT,
      'A class record',
      [...CAR, 'time'],
      ['A new record in {class}: {driver}, {time}!', '{driver} breaks the {class} record: {time}!'],
      3
    ),
    c(
      'rclose',
      RESULT,
      'Just missed the best time',
      [...CAR, 'gap'],
      ['So close! {driver} is just {gap} off the best time.', '{driver} misses the best time by {gap}.'],
      4
    ),
    c(
      'rcorrected',
      RESULT,
      'A time was corrected',
      TIME,
      ['Correction for car {no}, {driver}: {time}.', 'The time of {driver} is now {time}.'],
      2
    ),
    c(
      'rpenalty',
      RESULT,
      'A penalty',
      [...CAR, 'seconds', 'reason'],
      ['{seconds} seconds penalty for {driver}: {reason}.', '{driver} gets {seconds} seconds: {reason}.'],
      2
    ),
    c(
      'rpenaltyoff',
      RESULT,
      'A penalty is taken away',
      CAR,
      ['The penalty of {driver} is taken away.', 'That penalty for {driver} is taken back.'],
      2
    ),
    c(
      'rleader',
      HALL,
      'A new leader of the rally',
      ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'],
      ['{driver} leads the rally!', 'New leader: {driver}!', '{driver} takes the lead, {gap} ahead.'],
      3
    ),
    c(
      'rclassleader',
      HALL,
      'A new leader of a class',
      ['no', 'driver', 'name', 'nickname', 'car', 'class', 'total', 'gap'],
      ['{driver} leads {class}.', 'New leader in {class}: {driver}.'],
      4
    ),
    c(
      'rtopthree',
      HALL,
      'Into the top three',
      [...WHO, 'position'],
      ['{driver} moves up to {position} place.', '{driver} is now {position} in the rally.'],
      4
    ),
    c('rstandings', HALL, 'The standings (the Announce button)', ['standings'], ['{standings}'], 2),
    c(
      'rslot',
      HALL,
      'The groups go to their next stage',
      ['slot', 'groups'],
      ['Slot {slot}. {groups}.', 'Time to change stages. {groups}.', 'On to slot {slot}. {groups}.'],
      2
    ),
    c(
      'rslotsoon',
      HALL,
      'The slot is almost over',
      ['minutes'],
      ['{minutes} minutes left in this slot.', 'This slot ends in {minutes} minutes.'],
      2
    ),
    c('rlastslot', HALL, 'The last slot', ['slot'], ['This is the last slot.', 'The last slot of the rally has started.'], 3),
    c('rbreak', HALL, 'A break begins', ['clock'], ['Time for a break. We go on at {clock}.', 'Break! Be back at {clock}.'], 2),
    c(
      'rbreakover',
      HALL,
      'The break is almost over',
      ['minutes'],
      ['The break is almost over. {minutes} minutes to go.', '{minutes} minutes, then we go on.'],
      2
    ),
    c(
      'rlate',
      HALL,
      'A group is late',
      [...STAGE, 'minutes'],
      ['Group {group} is {minutes} minutes late on stage {stage}.', 'Stage {stage} is running {minutes} minutes late.'],
      3,
      false
    ),
    c(
      'rnotrun',
      HALL,
      'A car has not run its stage',
      CAR,
      ['{driver} still has to run stage {stage}.', 'Car {no} missed stage {stage}. Please come to the desk.'],
      2
    ),
    c(
      'rstagedone',
      HALL,
      'All cars have run a stage',
      [...CAR, 'time'],
      [
        'Stage {stage} is done. {driver} is the fastest with {time}.',
        'Every car has run stage {stage}. The best time is {time}, by {driver}.'
      ],
      3
    ),
    c('rclosed', HALL, 'A stage is closed', STAGE, ['Stage {stage}, {stagename}, is closed.', 'Stage {stage} is closed for now.'], 2),
    c('rreopened', HALL, 'A stage is open again', STAGE, ['Stage {stage}, {stagename}, is open again.', 'Stage {stage} is open again.'], 2),
    c('rhalf', HALL, 'Halfway', [...WHO], ['We are halfway, and {driver} leads.', 'Half of all runs are done. {driver} is in front.'], 3),
    c(
      'rlastrun',
      HALL,
      'The last run of the rally',
      CAR,
      ['This is the last run of the rally. All eyes on {driver}!', 'One run to go: {driver}, car {no}.'],
      3
    ),
    c(
      'rsoon',
      HALL,
      'The rally starts soon',
      ['minutes'],
      ['The rally starts in {minutes} minutes.', '{minutes} minutes to the start. Check in, please.'],
      2
    ),
    c(
      'rdone',
      END,
      'All runs are done, the results are provisional',
      ['event'],
      ['All stages are run. The results are provisional.', 'That was the last run! The results are provisional.'],
      2
    ),
    c(
      'rfinal',
      END,
      'The results are final, with the winner',
      ['event', 'driver', 'name', 'nickname', 'car', 'class', 'total'],
      ['The results are final. {driver} wins {event}!', 'It is official: {driver} is the winner of {event}!'],
      2
    ),
    c(
      'rpodium',
      END,
      'The first three',
      ['first', 'second', 'third'],
      [
        'Third, {third}. Second, {second}. And the winner, {first}!',
        'In third place, {third}. In second place, {second}. And first, {first}!'
      ],
      2
    ),
    c(
      'rclasswinner',
      END,
      'The winner of each class',
      ['driver', 'name', 'nickname', 'car', 'class', 'total'],
      ['The winner in {class}: {driver}.', '{driver} wins {class}.'],
      2
    ),
    c(
      'rpowerstage',
      END,
      'The winner of the Power Stage',
      [...WHO],
      ['{driver} wins the Power Stage!', 'The Power Stage goes to {driver}.'],
      2
    ),
    c('raward', END, 'The awards', [...WHO, 'award'], ['{award}: {driver}.', 'And {award} goes to {driver}.'], 2),
    c(
      'rchamp',
      END,
      'The championship leader',
      [...WHO, 'round', 'points'],
      [
        'After round {round}, {driver} leads the championship with {points} points.',
        '{driver} is on top of the championship: {points} points.'
      ],
      2
    ),
    c(
      'rchampwinner',
      END,
      'The champion',
      [...WHO, 'points'],
      ['{driver} is the champion!', 'The championship is over. {driver} wins it with {points} points!'],
      2
    ),
    c(
      'rpuncture',
      GAME,
      'A car had a puncture',
      CAR,
      ['Puncture for car {no}!', '{driver} has a puncture.', 'A flat tyre for {driver}!'],
      3
    ),
    c(
      'rbroken',
      GAME,
      'A part broke: the car is out',
      [...CAR, 'part'],
      ['Car {no}, {driver}, is out with a broken {part}.', 'The {part} is broken. It is over for {driver}.'],
      2
    ),
    c(
      'rdamage',
      GAME,
      'A car has new damage',
      [...CAR, 'part'],
      ['{driver} has damage to the {part}.', 'Damage to the {part} of car {no}.'],
      4,
      false
    ),
    c('rdry', GAME, 'A car ran out of fuel', CAR, ['{driver} is out of fuel!', 'The tank is empty for car {no}, {driver}.'], 2),
    c(
      'rfuellow',
      GAME,
      'Not enough fuel',
      CAR,
      ['{driver}, you do not have enough fuel for the next stage.', 'Not enough fuel, {driver}. Think about it before the next stage.'],
      2
    ),
    c('rtyresworn', GAME, 'Worn tyres', CAR, ['The tyres of {driver} are worn out.', '{driver} is on worn tyres.'], 4, false),
    c('rservice', GAME, 'A car goes into service', CAR, ['{driver} goes into service.', 'Car {no} is in service.'], 4, false),
    c('rserviceout', GAME, 'Out of service', CAR, ['{driver} is out of service.', 'Car {no} leaves service.'], 4, false),
    c(
      'rservicelate',
      GAME,
      'A car comes out of service late',
      [...CAR, 'minutes'],
      ['{driver} leaves service {minutes} minutes late.', 'Car {no} is {minutes} minutes late out of service.'],
      2
    ),
    c(
      'rweather',
      GAME,
      'The weather on a stage changed',
      ['stage', 'stagename', 'weather'],
      ['{weather} on stage {stage} now.', 'The weather changes on stage {stage}: {weather}.'],
      3
    ),
    c(
      'rforecast',
      GAME,
      'Other weather is coming',
      ['stage', 'stagename', 'weather'],
      ['{weather} is coming on stage {stage}.', 'Next on stage {stage}: {weather}.'],
      3
    ),
    c('rback', GAME, 'Back in the rally', CAR, ['{driver} is back in the rally.', 'Car {no} is repaired and drives again.'], 3, false),
    c('rprtime', PRACTICE, 'Practice: your time', [...WHO, 'time'], ['{time}.', 'Your time: {time}.'], 2),
    c('rprghost', PRACTICE, 'Practice: the gap to the ghost', [...WHO, 'gap'], ['{gap}.', 'That is {gap}.'], 2),
    c('rprsplit', PRACTICE, 'Practice: a split', [...WHO, 'split', 'gap'], ['{split}, {gap}.', '{gap} at {split}.'], 3),
    c(
      'rprpb',
      PRACTICE,
      'Practice: a personal best',
      [...WHO, 'time'],
      ['New personal best! {time}.', '{time}. You have never been faster!'],
      2
    ),
    c('rprjump', PRACTICE, 'Practice: a jump start', [...WHO], ['Jump start.', 'Too early!'], 1),
    c('rprmax', PRACTICE, 'Practice: max time', [...WHO], ['Max time.', 'Time is up.'], 2),
    c('rprstop', PRACTICE, 'Practice: run stopped', [...WHO], ['Run stopped.', 'Stopped. This run has no time.'], 2),
    c(
      'rboardlost',
      HARDWARE,
      'A timing board is lost',
      ['stages'],
      ['The timing of stage {stages} is lost. Please wait.', 'We have lost the timing of stage {stages}.'],
      1
    ),
    c(
      'rboardback',
      HARDWARE,
      'A timing board is back',
      ['stages'],
      ['The timing of stage {stages} is back.', 'The timing works again on stage {stages}.'],
      1
    ),
    c(
      'rsensor',
      HARDWARE,
      'A sensor that keeps switching',
      STAGE,
      ['A sensor on stage {stage} keeps switching. Please check it.', 'Please check the sensors on stage {stage}.'],
      2
    )
  ];
  // The ready-made sentences of before: a call of a saved set that still has exactly these gets the ones of now (sound.ts normalize).
  const OLD_LINES: Record<string, string[]> = {
    rcall: ['Car {no}, {driver}, to the line of stage {stage}, {stagename}.', 'Stage {stage}, {stagename}: car {no}, {driver}, please.'],
    rcallagain: ['Last call for car {no}, {driver}: stage {stage}, {stagename}.'],
    rnext: ['Car {no}, {driver}, get ready for stage {stage}.'],
    rpractice: ['Car {no}, practice.'],
    rready: ['Car {no} is ready.'],
    rgo: ['Go!'],
    rjump: ['Jump start, car {no}.'],
    rsplit: ['{split}: {gap}.'],
    rlastlap: ['Last lap for {driver}.'],
    rmaxwarn: ['{driver}, {seconds} seconds left.'],
    rmaxtime: ['Max time for car {no}, {driver}.'],
    rdnf: ['Car {no}, {driver}, does not finish this stage.'],
    rrerun: ['Car {no} runs the stage again.'],
    rmarshal: ['The marshal has stopped the car.'],
    rtime: ['{driver}, {time}, place {position}.', 'Car {no} {time}, place {position} on the stage.'],
    rclassbest: ['{driver}, {time}, fastest in {class}.'],
    rpb: ['{driver}, {time}, a personal best.'],
    rstagebest: ['Stage best for {driver}: {time}.', '{driver} is fastest on this stage: {time}.'],
    rrecord: ['A new stage record! {driver}, {time}.'],
    rcorrected: ['Correction: car {no}, {driver}, {time}.'],
    rleader: ['{driver} leads the rally, {gap} ahead.', 'New leader: {driver}.'],
    rclassleader: ['{driver} leads {class}.'],
    rslot: ['Slot {slot}. {groups}.'],
    rlate: ['Group {group} is {minutes} minutes late on stage {stage}.'],
    rclosed: ['Stage {stage}, {stagename}, is closed.'],
    rdone: ['All stages are run. The results are provisional.'],
    rfinal: ['The results are final. {driver} wins {event}.'],
    rpodium: ['Third, {third}. Second, {second}. And the winner, {first}!'],
    rclasswinner: ['{class}: {driver}.'],
    rpuncture: ['Puncture for car {no}!', '{driver} had a puncture.'],
    rbroken: ['Car {no}, {driver}, is out with a broken {part}.'],
    rdamage: ['Damage to the {part} of car {no}.'],
    rdry: ['Car {no}, {driver}, has run out of fuel.'],
    rservice: ['Car {no} into service.'],
    rservicelate: ['Car {no} out of service, {minutes} minutes late.'],
    rweather: ['{weather} on stage {stage}, {stagename}.'],
    rforecast: ['{weather} is coming on stage {stage}.'],
    rboardlost: ['The timing of stage {stages} is lost.'],
    rboardback: ['The timing of stage {stages} is back.']
  };
  // The calls that came later, and the older call each belongs to: in a saved set without that one they stay off as well.
  const LIKE: Record<string, string> = {
    rjumppen: 'rjump',
    rnodepart: 'rjump',
    rbeamheld: 'rjump',
    rnogreen: 'rjump',
    rfirstcar: 'rslot',
    ronpace: 'rstagebest',
    rmarshalgo: 'rmarshal',
    rfirsttime: 'rstagebest',
    rclassrecord: 'rrecord',
    rclose: 'rtime',
    rpenalty: 'rmaxtime',
    rpenaltyoff: 'rmaxtime',
    rtopthree: 'rleader',
    rslotsoon: 'rslot',
    rlastslot: 'rslot',
    rbreak: 'rslot',
    rbreakover: 'rslot',
    rnotrun: 'rslot',
    rstagedone: 'rclosed',
    rreopened: 'rclosed',
    rhalf: 'rleader',
    rlastrun: 'rdone',
    rsoon: 'rslot',
    rpowerstage: 'rclasswinner',
    raward: 'rclasswinner',
    rchamp: 'rfinal',
    rchampwinner: 'rfinal',
    rfuellow: 'rdry',
    rtyresworn: 'rdamage',
    rserviceout: 'rservice',
    rback: 'rbroken',
    rsensor: 'rboardlost'
  };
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
    seconds: ['Seconds: left until the max time, or of a penalty', 20],
    standings: ['The first three with their gaps, as a sentence', 'Leader, car 3, Pieter Jansen. Car 7, Lotte Visser, 0.71 behind'],
    slot: ['The rotation slot', 4],
    groups: ['Which group goes to which stage', 'Group A to stage 4, Snow Pass. Group B to stage 5, Harbour Sprint'],
    minutes: ['Minutes: how late, or how long still', 4],
    clock: ['The time of the clock at which it goes on', '21:15'],
    reason: ['Why there is a penalty', 'late to the line'],
    award: ['The name of the award', 'Best newcomer'],
    round: ['The round of the championship', 4],
    points: ['The points in the championship', 86],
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
      .replace(/(?<![\d.,:])1 (minute|second|point)s\b/g, '1 $1')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim();

  const api = {
    catalogue: AC,
    CALLS,
    OLD_LINES,
    LIKE,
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
