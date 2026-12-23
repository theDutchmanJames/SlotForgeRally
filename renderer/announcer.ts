// The voice of the app: the calls it can say (with the words each one can use), the sounds beside them, and how a time, a gap or a place is said.
// What happens in a rally gives the calls in rallycalls.js; a lap race has racecalls.js. Nothing here plays sound (sound.js).
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  // The calls of the first audio version. vars: the placeholders a line of that call can use. lines: the default sentences.
  const CALLS = [
    {
      id: 'prerace',
      group: 'Start',
      label: 'Before the start: said when Start is pressed (the start lights wait until it is finished)',
      vars: ['heat', 'heats', 'final', 'track'],
      lines: ['Drivers, get ready. The race is about to start!']
    },
    { id: 'countdown5', group: 'Start', label: 'Light 1 comes on: 5', vars: [], lines: ['5'] },
    { id: 'countdown4', group: 'Start', label: 'Light 2 comes on: 4', vars: [], lines: ['4'] },
    { id: 'countdown3', group: 'Start', label: 'Light 3 comes on: 3', vars: [], lines: ['3'] },
    { id: 'countdown2', group: 'Start', label: 'Light 4 comes on: 2', vars: [], lines: ['2'] },
    { id: 'countdown1', group: 'Start', label: 'Light 5 comes on: 1', vars: [], lines: ['1'] },
    {
      id: 'lightsout',
      group: 'Start',
      label: 'Lights out, the race starts',
      vars: ['heat', 'heats', 'final'],
      lines: ['Go go go!', 'Lights out and away we go', 'Green light, race!']
    },
    {
      id: 'newleader',
      group: 'Positions',
      label: 'A new leader',
      vars: ['driver', 'other'],
      lines: ['{driver} takes the lead', '{driver} is the new leader', 'New leader: {driver}']
    },
    {
      id: 'overtake',
      group: 'Positions',
      label: 'A driver moves up a place',
      vars: ['driver', 'other', 'position'],
      lines: ['{driver} passes {other} for position {position}', '{driver} overtakes {other}']
    },
    // Race progress: how far the race is, and the heats. Said by the race itself, not about one driver.
    {
      id: 'lapstogo',
      group: 'Race progress',
      label: 'Laps to go in a race by laps (you choose how many)',
      vars: ['driver', 'left', 'laps'],
      lines: ['{left} to go, {driver} leads', '{left} to go']
    },
    {
      id: 'timetogo',
      group: 'Race progress',
      label: 'Minutes to go in a timed race (you choose how many)',
      vars: ['driver', 'left'],
      lines: ['{left} to go, {driver} leads', '{left} left']
    },
    {
      id: 'distance',
      group: 'Race progress',
      label: 'Race distance reached (you choose the distances)',
      vars: ['percent', 'driver', 'left', 'laps'],
      lines: ['{percent} percent of the race done, {driver} leads', '{percent} percent distance, {left} to go']
    },
    {
      id: 'lastlap',
      group: 'Race progress',
      label: 'The leader starts the last lap',
      vars: ['driver', 'laps'],
      lines: ['Last lap! {driver} leads', 'Final lap', 'Last lap, {driver} is in front']
    },
    {
      id: 'lastlapother',
      group: 'Race progress',
      defaultOn: false,
      label: 'Another driver starts the last lap (not the leader)',
      vars: ['driver', 'laps'],
      lines: ['{driver} starts the last lap', '{driver} is on the last lap']
    },
    {
      id: 'nextheat',
      group: 'Race progress',
      label: 'The next heat is ready (a heat-based race)',
      vars: ['heat', 'heats'],
      lines: ['Next up: heat {heat} of {heats}', 'Heat {heat} is ready']
    },
    {
      id: 'nextfinal',
      group: 'Race progress',
      label: 'The next final is ready (a heat-based race with finals)',
      vars: ['final'],
      lines: ['Next up: final {final}', 'Final {final} is ready']
    },
    {
      id: 'lineup',
      group: 'Race progress',
      defaultOn: false,
      label: 'The line-up of the next heat or final is read (said after the call that the next heat is ready)',
      vars: ['heat', 'heats', 'final', 'lineup'],
      lines: ['{lineup}', 'On the grid: {lineup}']
    },
    {
      id: 'heatend',
      group: 'Race progress',
      label: 'A heat is finished (said instead of the finished call, except after the last heat)',
      vars: ['heat', 'heats'],
      lines: ['Heat {heat} of {heats} is finished', 'End of heat {heat}']
    },
    {
      id: 'finalend',
      group: 'Race progress',
      label: 'A final is finished (said instead of the finished call, except after the last final)',
      vars: ['final'],
      lines: ['Final {final} is finished', 'End of final {final}']
    },
    // Gaps and battles: worked out from the times of the laps, said when a lap is completed
    {
      id: 'closing',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver closes in on the car in front (you choose how close)',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: ['{driver} is {gap} behind {other}', '{driver} is closing in on {other}']
    },
    {
      id: 'battle',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A battle for a place: two drivers stay close for several laps',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: ['A battle for {position} place between {driver} and {other}', '{driver} is right behind {other}, who will give way?']
    },
    {
      id: 'lapped',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver is lapped by the leader',
      vars: ['driver', 'other', 'lapsdown'],
      lines: ['{driver} is lapped by {other}', '{driver} goes a lap down']
    },
    {
      id: 'fastestlap',
      group: 'Laps and records',
      label: 'Fastest lap of the race',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['Fastest lap of the race for {driver}, {time}', '{driver} sets the fastest lap, {time}']
    },
    {
      id: 'trackrecord',
      group: 'Laps and records',
      label: 'New track record',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['New track record! {driver}, {time}', 'Track record for {driver}, {time}']
    },
    {
      id: 'personalbest',
      group: 'Laps and records',
      label: 'Personal best',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['Personal best for {driver}, {time}', '{driver} improves their best lap, {time}']
    },
    {
      id: 'firstlap',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A driver completes the first lap',
      vars: ['driver', 'time', 'lap'],
      lines: ['{driver} completes the first lap, {time}', 'First lap done for {driver}, {time}']
    },
    {
      id: 'nearrecord',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A lap close to the track record (you choose how close)',
      vars: ['driver', 'time', 'lap', 'record', 'off'],
      lines: ['{driver} is {off} off the track record', 'Just {off} short of the record for {driver}']
    },
    {
      id: 'pitin',
      group: 'Pit and fuel',
      label: 'A car stops in the pits',
      vars: ['driver'],
      lines: ['{driver} is in the pits', '{driver} pits']
    },
    {
      id: 'pitout',
      group: 'Pit and fuel',
      label: 'A car leaves the pits',
      vars: ['driver', 'pit', 'fuel'],
      lines: ['{driver} is back on track', '{driver} leaves the pits']
    },
    {
      id: 'fuelhalf',
      group: 'Pit and fuel',
      defaultOn: false,
      label: 'A car has used half of its fuel',
      vars: ['driver', 'fuel'],
      lines: ['{driver} is at half tank', '{driver} has half a tank left']
    },
    {
      id: 'fuellow',
      group: 'Pit and fuel',
      label: 'A car is low on fuel',
      vars: ['driver', 'fuel'],
      lines: ['{driver} is low on fuel', '{driver}, fuel is getting low']
    },
    {
      id: 'outoffuel',
      group: 'Pit and fuel',
      label: 'A car is out of fuel',
      vars: ['driver'],
      lines: ['{driver} is out of fuel', '{driver} has run dry']
    },
    {
      id: 'refuelled',
      group: 'Pit and fuel',
      defaultOn: false,
      label: 'A car has refuelled (said when the pit stop is over)',
      vars: ['driver', 'refuelled', 'fuel', 'pit'],
      lines: ['{driver} has refuelled, {refuelled} litres', '{driver} takes on {refuelled} litres']
    },
    {
      id: 'damagehit',
      group: 'Damage',
      defaultOn: false,
      label: 'A car gets damage points (a hit or a deslot)',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} has damage, {damage} points', '{driver} takes a hit']
    },
    {
      id: 'damagelevel',
      group: 'Damage',
      label: 'A car reaches a level of damage that asks for a repair in the pits',
      vars: ['driver', 'damage', 'level', 'repair', 'when'],
      lines: ['{driver}, {level}! Pit {when}', '{driver} has {level}, come in {when} for {repair}']
    },
    {
      id: 'damagecritical',
      group: 'Damage',
      label: 'A car reaches a level of damage that ends its race (the car is retired or disqualified when it stops in the pits)',
      vars: ['driver', 'damage', 'level', 'when'],
      lines: ['{driver}, {level}! Come into the pits, your car is finished', '{driver}, the car is too damaged, box box']
    },
    {
      id: 'damagelate',
      group: 'Damage',
      label: 'A car is late for the pits with its damage (also when it gets penalty points for it)',
      vars: ['driver', 'damage', 'level', 'points'],
      lines: ['{driver}, come in for the repair now', '{driver} is late for the pits, {level}']
    },
    {
      id: 'repairearly',
      group: 'Damage',
      label: 'A car leaves the pits before the repair is done (the damage stays)',
      vars: ['driver', 'damage', 'level', 'repair', 'points'],
      lines: ['{driver} left too early, the damage is not repaired', '{driver}, you left before the repair was done']
    },
    {
      id: 'repaired',
      group: 'Damage',
      label: 'A car is repaired (said when the repair is done)',
      vars: ['driver', 'level', 'repair'],
      lines: ['{driver} is repaired', '{driver}, damage repair complete']
    },
    {
      id: 'damageout',
      group: 'Damage',
      label: 'A car is retired because of its damage',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} is out with damage', '{driver} retires, the car is too damaged']
    },
    {
      id: 'damagedq',
      group: 'Damage',
      label: 'A car is disqualified because of its damage',
      vars: ['driver', 'damage', 'level'],
      lines: ['{driver} is disqualified, the car is too damaged', 'Disqualified for damage: {driver}']
    },
    {
      id: 'failure',
      group: 'Car Failures',
      label: 'A car gets a failure that asks for a stop in the pits (a random one, or one the Race Director gives)',
      vars: ['driver', 'failure', 'repair', 'when'],
      lines: ['{driver}, {failure}! Pit {when}', '{driver} has a problem: {failure}, come in {when} for {repair}']
    },
    {
      id: 'failurecritical',
      group: 'Car Failures',
      label: 'A car gets a failure that ends its race (the car is retired or disqualified when it stops in the pits)',
      vars: ['driver', 'failure', 'when'],
      lines: ['{driver}, {failure}! Come into the pits, your car is finished', '{driver}, {failure}, box box']
    },
    {
      id: 'failurelate',
      group: 'Car Failures',
      label: 'A car is late for the pits with its failure (also when it gets penalty points for it)',
      vars: ['driver', 'failure', 'points'],
      lines: ['{driver}, come in now, {failure}', '{driver} is late for the pits, {failure}']
    },
    {
      id: 'failureearly',
      group: 'Car Failures',
      label: 'A car leaves the pits before the failure is cleared (the failure stays)',
      vars: ['driver', 'failure', 'points'],
      lines: ['{driver} left too early, the {failure} is not fixed', '{driver}, you left before the stop was done']
    },
    {
      id: 'failurerepaired',
      group: 'Car Failures',
      label: 'A failure is cleared (said when the stop is done)',
      vars: ['driver', 'failure', 'repair'],
      lines: ['{driver}, failure repair complete', '{driver}, the {failure} is cleared']
    },
    {
      id: 'failureout',
      group: 'Car Failures',
      label: 'A car is retired because of a failure',
      vars: ['driver', 'failure'],
      lines: ['{driver} is out, {failure}', '{driver} retires with {failure}']
    },
    {
      id: 'failuredq',
      group: 'Car Failures',
      label: 'A car is disqualified because of a failure',
      vars: ['driver', 'failure'],
      lines: ['{driver} is disqualified, {failure}', 'Disqualified for {failure}: {driver}']
    },
    {
      id: 'weathercloudy',
      group: 'Weather',
      label: 'The sky clouds over (the weather becomes Cloudy: rain is coming)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['It is getting cloudy, rain is on its way', 'Clouds are building up']
    },
    {
      id: 'weatherwet',
      group: 'Weather',
      label: 'It starts to rain (the weather becomes Wet)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['It is raining. The track is wet', 'The rain has started']
    },
    {
      id: 'weatherclearing',
      group: 'Weather',
      label: 'The rain has stopped and the track is drying (Clearing)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['The rain has stopped, the track is drying', 'The skies are clearing']
    },
    {
      id: 'weatherdry',
      group: 'Weather',
      label: 'The track is dry again',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: ['The track is dry again', 'Dry weather, the track is dry again']
    },
    {
      id: 'weatherconditions',
      group: 'Weather',
      label: 'The conditions on the track (said at lights out, and after every change of the weather)',
      vars: ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      lines: [
        'Track temperature {tracktemp}, air temperature {airtemp}, wind {windspeed} from the {winddir}',
        'Conditions: track {tracktemp}, air {airtemp}, wind {windspeed}, {winddir}'
      ]
    },
    {
      id: 'tyrechange',
      group: 'Weather',
      label: 'A car has new tyres (said when the pit stop starts)',
      vars: ['driver', 'tyre', 'weather'],
      lines: ['{driver} is on {tyre} tyres', '{driver} changes to {tyre} tyres']
    },
    {
      id: 'wrongtyres',
      group: 'Weather',
      label: 'A car did not change tyres in time (when there are no penalty points for it)',
      vars: ['driver', 'tyre', 'weather'],
      lines: ['{driver} is on the wrong tyres', '{driver} stays out on {tyre} tyres']
    },
    {
      id: 'tyrepenalty',
      group: 'Weather',
      label: 'A car gets penalty points for the wrong tyres (said instead of the penalty call)',
      vars: ['driver', 'points', 'tyre', 'weather'],
      lines: ['Penalty for {driver}, wrong tyres', '{driver} is penalised for the tyres']
    },
    // Tyre wear (1.42.0): said for a race with a Tyre Wear System (the levels of the first call are set in the system)
    {
      id: 'tyrelevel',
      group: 'Tyre wear',
      label: "A car's tyres reach a wear level (the levels are set in the Tyre Wear System: 50, 25 and 10% to begin with)",
      vars: ['driver', 'tyre', 'percent', 'left'],
      lines: ['{driver}, tyres at {percent} percent', '{driver} has {left} of tyre left']
    },
    {
      id: 'tyreworn',
      group: 'Tyre wear',
      label: "A car's tyres are worn out (0% life left)",
      vars: ['driver', 'tyre'],
      lines: ["{driver}'s tyres are gone, box box", '{driver} has no tyres left']
    },
    {
      id: 'tyrenew',
      group: 'Tyre wear',
      label: 'A car has new tyres (said when the tyre change is done)',
      vars: ['driver', 'tyre', 'sets'],
      lines: ['{driver}, fresh {tyre} tyres fitted', '{driver} has new {tyre} tyres']
    },
    {
      id: 'tyrelast',
      group: 'Tyre wear',
      label: 'A car fits the last set of a tyre',
      vars: ['driver', 'tyre'],
      lines: ['{driver} is on the last set of {tyre}', 'Last {tyre} set for {driver}']
    },
    {
      id: 'tyrequeued',
      group: 'Tyre wear',
      label: 'The Race Director queued a tyre for the next pit stop',
      vars: ['driver', 'tyre'],
      lines: ['{driver}, {tyre} tyres for the next stop', '{tyre} tyres are waiting for {driver}']
    },
    {
      id: 'tyreearly',
      group: 'Tyre wear',
      label: 'A car left the pits before the tyre change was done',
      vars: ['driver', 'tyre', 'percent'],
      lines: ['{driver} left too early, still on the old tyres', '{driver} is out on worn tyres']
    },
    {
      id: 'penalty',
      group: 'Penalties',
      label: 'Penalty points given',
      vars: ['driver', 'points'],
      lines: ['Penalty for {driver}', '{driver} gets a penalty']
    },
    {
      id: 'specialpenalty',
      group: 'Penalties',
      label: 'A special penalty (drivethrough, stop and go...)',
      vars: ['driver', 'penalty'],
      lines: ['{driver}, {penalty}', '{penalty} for {driver}']
    },
    {
      id: 'penaltyserved',
      group: 'Penalties',
      defaultOn: false,
      label: 'A special penalty has been served',
      vars: ['driver', 'penalty'],
      lines: ['{driver} has served the {penalty}', '{penalty} served by {driver}']
    },
    {
      id: 'penaltyforgiven',
      group: 'Penalties',
      defaultOn: false,
      label: 'A special penalty is forgiven (by the Race Director, also in the review after the race)',
      vars: ['driver', 'penalty'],
      lines: ['The {penalty} for {driver} is forgiven', '{driver} is let off the {penalty}']
    },
    {
      id: 'penaltytime',
      group: 'Penalties',
      defaultOn: false,
      label: 'Time is added to a driver (by the Race Director, also in the review after the race)',
      vars: ['driver', 'added'],
      lines: ['{added} added to the time of {driver}', '{driver} gets a time penalty of {added}']
    },
    {
      id: 'disqualified',
      group: 'Penalties',
      label: 'A driver is disqualified',
      vars: ['driver'],
      lines: ['{driver} is disqualified', 'Disqualified: {driver}']
    },
    { id: 'yellowflag', group: 'Flags', label: 'Yellow flag', vars: [], lines: ['Yellow flag, take care', 'Yellow flag'] },
    {
      id: 'yellowtarget',
      group: 'Flags',
      label: 'The yellow flag target lap time (said after the yellow flag call, when the race has a target)',
      vars: ['target'],
      lines: ['Target lap time is {target}', 'Yellow flags, target lap time is {target}']
    },
    {
      id: 'yellowfast',
      group: 'Flags',
      label: 'A driver is faster than the yellow flag target (a full lap under yellow)',
      vars: ['driver', 'time', 'lap', 'target'],
      lines: ['{driver}, too fast under yellow', '{driver}, slow down, the yellow flag is up']
    },
    { id: 'redflag', group: 'Flags', label: 'Red flag', vars: [], lines: ['Red flag, the race is stopped', 'Red flag'] },
    {
      id: 'greenflag',
      group: 'Flags',
      label: 'Green flag (the yellow or red flag is over)',
      vars: [],
      lines: ['Green flag, racing again', 'Back to green']
    },
    {
      id: 'lanecall',
      group: 'Safety',
      defaultOn: false,
      label: 'A lane calls for the marshal (the Call button)',
      vars: ['driver', 'lane'],
      lines: ['{driver} calls for the marshal', 'Marshal call from lane {lane}']
    },
    {
      id: 'nolap',
      group: 'Safety',
      defaultOn: false,
      label: 'A car has not completed a lap for a while (you choose how long)',
      vars: ['driver', 'lane', 'seconds'],
      lines: ['No lap from {driver} for {seconds} seconds', 'Is {driver} stuck? Lane {lane}']
    },
    {
      id: 'trackmatelost',
      group: 'Safety',
      defaultOn: false,
      label: 'The Trackmate connection is lost (during a race)',
      vars: [],
      lines: ['Trackmate connection lost', 'Lost contact with the Trackmate']
    },
    {
      id: 'trackmateback',
      group: 'Safety',
      defaultOn: false,
      label: 'The Trackmate is connected again (during a race)',
      vars: [],
      lines: ['Trackmate is back', 'Trackmate connected again']
    },
    {
      id: 'finished',
      group: 'Finish',
      label: 'The race is finished',
      vars: ['heat', 'heats', 'final'],
      lines: ['The race is finished', 'Chequered flag']
    },
    {
      id: 'podium',
      group: 'Finish',
      label: 'Second and third place',
      vars: ['driver', 'position', 'laps'],
      lines: ['{driver} finishes {position}', 'In {position} place, {driver}']
    },
    {
      id: 'winner',
      group: 'Finish',
      label: 'The winner',
      vars: ['driver', 'name', 'nickname', 'callsign', 'laps'],
      lines: ['{driver} leads the provisional results', 'Provisional first place for {driver}']
    }
  ];
  // Ambient Race Sounds (1.48.0): sounds the user brings, played on a channel of their own at the same time as the spoken calls (sound.js). They are not calls: they say nothing, have no sentences,
  // and are silent until a sound file is added. Each one starts when one of the events below happens (on: the id of a call that is about to be said, or an event with no call of its own: lapdone),
  // and can be cut short by another (stop). vars: ['driver'] means the event is about one car, so the sound can have the conditions "only for this driver", "top N" and "gap under".
  // opts: what the sound can be set to besides its volume and its delay: who (which cars: all, the leader, cars that are close to another), cut (stop it when the stop event comes).
  // cool: the sound is the kind that comes often, so it can have "not again within".
  // loop: the sound plays again and again from its start moment (on) until its stop moment (stop), with a fade in and a fade out (opts: fade). A moment can be a call (see CALLS), lapdone, or the state the weather
  // is said to be in: weatherconditions:dry, :cloudy, :wet or :clearing.
  const AMBIENT_GROUP = 'Ambient Race Sounds';
  const AMBIENT = [
    {
      id: 'ambpass',
      section: 'On the track',
      label: 'A car crosses the line (a lap is set)',
      on: ['lapdone'],
      vars: ['driver'],
      opts: ['who'],
      cool: true
    },
    { id: 'ambpitin', section: 'Pit lane', label: 'A car stops in the pits (braking, tyre squeal)', on: ['pitin'], vars: ['driver'] },
    {
      id: 'ambpitwork',
      section: 'Pit lane',
      label: 'The pit crew at work (wheel guns, fuel, tools)',
      on: ['pitin'],
      stop: ['pitout'],
      vars: ['driver'],
      opts: ['cut']
    },
    { id: 'ambpitout', section: 'Pit lane', label: 'A car leaves the pits (pulls away)', on: ['pitout'], vars: ['driver'] },
    {
      id: 'ambrefuel',
      section: 'Pit lane',
      label: 'A car has been refuelled, as the stop ends (the pump stops, the fuel cap)',
      on: ['refuelled'],
      vars: ['driver']
    },
    {
      id: 'ambtyres',
      section: 'Pit lane',
      label: 'New tyres have been fitted, during a stop (the last wheel nut)',
      on: ['tyrenew', 'tyrechange'],
      vars: ['driver']
    },
    {
      id: 'ambrepair',
      section: 'Pit lane',
      label: 'A repair is done (a tool put down)',
      on: ['repaired', 'failurerepaired'],
      vars: ['driver']
    },
    {
      id: 'ambprerace',
      section: 'The start',
      label: 'Start is pressed, before the lights (engines revving, the crowd)',
      on: ['prerace'],
      vars: []
    },
    {
      id: 'ambbeep',
      section: 'The start',
      label: 'A start light comes on (a beep)',
      on: ['countdown5', 'countdown4', 'countdown3', 'countdown2', 'countdown1'],
      vars: []
    },
    { id: 'amblightsout', section: 'The start', label: 'Lights out, the race starts (engines roar)', on: ['lightsout'], vars: [] },
    { id: 'ambyellow', section: 'Flags', label: 'Yellow flag (a caution horn)', on: ['yellowflag'], vars: [] },
    { id: 'ambred', section: 'Flags', label: 'Red flag (a siren)', on: ['redflag'], vars: [] },
    { id: 'ambgreen', section: 'Flags', label: 'Green flag (a short horn)', on: ['greenflag'], vars: [] },
    { id: 'amblastlap', section: 'Race moments', label: 'The leader starts the last lap (the bell)', on: ['lastlap'], vars: ['driver'] },
    {
      id: 'ambfinish',
      section: 'Race moments',
      label: 'The race, a heat or a final is finished (the finish horn, the crowd)',
      on: ['finished', 'heatend', 'finalend'],
      vars: []
    },
    { id: 'ambwinner', section: 'Race moments', label: 'The winner (a fanfare)', on: ['winner'], vars: ['driver'] },
    { id: 'ambpodium', section: 'Race moments', label: 'The second and third place (applause)', on: ['podium'], vars: ['driver'] },
    {
      id: 'ambconfirmed',
      section: 'Race moments',
      label: 'Confirmed winner after results are saved (podium sting)',
      on: ['finalwinner'],
      vars: ['driver']
    },
    {
      id: 'ambnextheat',
      section: 'Race moments',
      label: 'The next heat or final is about to start (the heat horn)',
      on: ['nextheat', 'nextfinal'],
      vars: []
    },
    { id: 'ambleader', section: 'The crowd', label: 'A new leader (the crowd roars)', on: ['newleader'], vars: ['driver'], cool: true },
    {
      id: 'ambfastest',
      section: 'The crowd',
      label: 'Fastest lap of the race, or a new track record (applause)',
      on: ['fastestlap', 'trackrecord'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambovertake',
      section: 'The crowd',
      label: 'A driver moves up a place (the crowd says ooh)',
      on: ['overtake'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambdamagehit',
      section: 'Trouble',
      label: 'A car takes a hit (a crash, a crunch)',
      on: ['damagehit'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambdamagecrit',
      section: 'Trouble',
      label: 'A car is in critical trouble (an alarm)',
      on: ['damagecritical', 'failurecritical'],
      vars: ['driver']
    },
    {
      id: 'ambfailure',
      section: 'Trouble',
      label: 'A car has a failure (a bang, a hiss)',
      on: ['failure', 'failurecritical'],
      vars: ['driver']
    },
    { id: 'ambfuellow', section: 'Trouble', label: 'Fuel is running low (a warning beep)', on: ['fuellow'], vars: ['driver'] },
    {
      id: 'ambnofuel',
      section: 'Trouble',
      label: 'A car runs out of fuel (the engine splutters and dies)',
      on: ['outoffuel'],
      vars: ['driver']
    },
    {
      id: 'ambpenalty',
      section: 'Trouble',
      label: 'A penalty is given (a short buzzer)',
      on: ['penalty', 'specialpenalty'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambout',
      section: 'Trouble',
      label: 'A car is out of the race: retired or disqualified (a long horn)',
      on: ['damageout', 'failureout', 'damagedq', 'failuredq', 'disqualified'],
      vars: ['driver']
    },
    {
      id: 'ambparaddock',
      section: 'Background sounds',
      label:
        'The paddock, before the start and between heats: from the pre-race call, or the end of a heat, until the lights go out (a murmuring crowd)',
      on: ['prerace', 'heatend', 'finalend'],
      stop: ['lightsout'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambcrowd',
      section: 'Background sounds',
      label: 'The crowd during the race: from lights out until the race, heat or final is finished (a murmuring crowd)',
      on: ['lightsout'],
      stop: ['finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    { id: 'ambthunder', section: 'Weather', label: 'The rain starts (a clap of thunder)', on: ['weatherwet'], vars: [] },
    {
      id: 'ambrain',
      section: 'Weather',
      label: 'Rain, for as long as it is wet (needs a Weather System)',
      on: ['weatherconditions:wet'],
      stop: ['weatherconditions:cloudy', 'weatherconditions:clearing', 'weatherconditions:dry', 'finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambdry',
      section: 'Weather',
      label: 'Dry weather, for as long as it is dry (birds, a light breeze; needs a Weather System)',
      on: ['weatherconditions:dry'],
      stop: ['weatherconditions:cloudy', 'weatherconditions:wet', 'weatherconditions:clearing', 'finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    }
  ];
  // the values a placeholder can have, in the order they are shown to the user
  const VARS = {
    driver: 'The driver, as the set says (name, nickname or callsign)',
    name: "The driver's name",
    nickname: "The driver's nickname",
    callsign: "The driver's callsign",
    team: 'The name of the team of the car (empty when the car races without a team)',
    other: 'The other driver involved (the one who was passed, or the leader before)',
    time: 'The lap time, as spoken',
    position: 'The position, as a word',
    lap: 'The lap number the time was set in',
    laps: 'The number of laps of the race (the laps driven so far when there is no lap limit)',
    percent: 'The race distance reached, in percent (in the tyre wear calls: the life the tyres have left, in percent)',
    left: 'What is left of the race: laps or minutes (in the tyre wear call: what is left of the tyres, as laps (14 laps) or as distance (205 metres) in a Distance Race)',
    lane: 'The number of the lane',
    seconds: 'How long a car has not completed a lap, in seconds',
    fuel: 'Litres of fuel left (empty when the race has no fuel)',
    points: "The driver's penalty points (in the penalty call: the points just given)",
    penalty: 'The name of the special penalty',
    gap: 'The gap to the car in front, as spoken (0.8 seconds)',
    lapsdown: 'How many laps a lapped driver is behind (1 lap)',
    heat: 'The number of the heat (empty when it is not a heat-based race, and in a final)',
    heats: 'The number of heats of the race (empty in a final)',
    final: 'The letter of the final, A or B (empty when it is not a final)',
    lineup: 'The drivers of the next heat or final with their lanes (Alex in lane 1, Sam in lane 2 and Kim in lane 3)',
    car: "The driver's slot car",
    best: "The driver's best lap of this race, as spoken",
    track: 'The name of the track',
    target: 'The yellow flag target lap time, as spoken (7.5 seconds)',
    gapahead: 'The gap to the car in front right now, as spoken (empty for the leader)',
    record: 'The track record, as spoken (empty when the track has none; in the track record call: the old record)',
    improved: 'How much better the lap was than the best before it (0.12 seconds)',
    off: 'How far a lap was from the track record (0.04 seconds)',
    pit: 'How long the pit stop took, as spoken (7.4 seconds)',
    refuelled: 'Litres of fuel put in during the pit stop',
    added: 'The time that was added, as spoken (5 minutes, 30 seconds)',
    tyre: 'The tyres of the car, as a word (Wet, Soft, Intermediate...)',
    sets: 'How many sets of that tyre the car has left (empty when the race has no limit on the sets)',
    weather: 'The weather now: dry, cloudy, wet or clearing',
    failure: 'The name of the failure of the car (Slow Puncture, Brakes not working...)',
    damage: 'The damage points the car has now',
    level: 'The name of the damage level of the car (Light damage, Heavy damage...)',
    repair: 'How long the repair takes, as spoken (10 seconds; empty when the level has no time)',
    when: 'How soon the driver should pit: whenever you can, or as fast as you can',
    tracktemp: 'The track temperature in the weather, as spoken (24 degrees)',
    airtemp: 'The air temperature, as spoken (20 degrees)',
    windspeed: 'The wind speed, as spoken (16 kilometres per hour)',
    winddir: 'Where the wind comes from, as spoken (south west)'
  };
  const SAMPLE = {
    target: '15 seconds',
    team: 'Red Racers',
    driver: 'Alex',
    name: 'Alex',
    nickname: 'Speedy',
    callsign: 'ALX',
    other: 'Sam',
    time: '5.12',
    position: 'second',
    percent: '50',
    left: '5 laps',
    fuel: '12',
    lane: '2',
    seconds: '60',
    points: '2',
    penalty: 'drivethrough',
    lap: '4',
    laps: '10',
    gap: '0.8 seconds',
    lapsdown: '1 lap',
    heat: '2',
    heats: '3',
    final: 'A',
    lineup: 'Alex in lane 1, Sam in lane 2 and Kim in lane 3',
    car: 'Porsche 956',
    best: '5.10',
    track: 'Living room',
    gapahead: '0.8 seconds',
    record: '5.01',
    improved: '0.12 seconds',
    off: '0.04 seconds',
    pit: '7.4 seconds',
    refuelled: '8',
    added: '5 minutes',
    tyre: 'Wet',
    sets: '1',
    weather: 'wet',
    failure: 'Slow Puncture',
    damage: '6',
    level: 'Medium damage',
    repair: '15 seconds',
    when: 'whenever you can',
    tracktemp: '17 degrees',
    airtemp: '15 degrees',
    windspeed: '22 kilometres per hour',
    winddir: 'west'
  };
  AC.extend(CALLS, VARS, SAMPLE);
  const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const ordinal = (n: number) => ORD[n] || `${n}th`;
  // a lap time as it is spoken: 5.12 (two decimals), or 1 minute 5.12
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
  // which conditions the sentences of a call can have: the driver the call is about, his position, the lap time (calls that say a time), the gap to the car in front
  const conditionsOf = (call: { vars?: string[] } | null | undefined) => {
    const v = (call && call.vars) || [],
      driver = v.includes('driver');
    return { driver, top: driver, time: v.includes('time'), gap: driver };
  };
  // a small difference as it is spoken: 0.12 seconds, 1 second (two decimals, because lap times are)
  function speakDiff(ms: number, decimals = 2) {
    if (Number(decimals) === 3 && Number.isFinite(ms)) return speakTime(Math.abs(ms), 3) + ' seconds';
    if (!Number.isFinite(ms)) return '';
    const cs = Math.round(Math.abs(ms) / 10);
    if (cs >= 6000) return speakTime(cs * 10);
    const t = (cs / 100).toFixed(2);
    return t === '1.00' ? '1 second' : `${t} seconds`;
  }
  // a stretch of time as it is spoken, in whole seconds: 30 seconds, 5 minutes, 1 minute 30 seconds
  function speakSpan(ms: number | undefined) {
    const t = Math.round(Number(ms) / 1000);
    if (!(t > 0)) return '';
    const m = Math.floor(t / 60),
      sec = t % 60;
    return [m ? `${m} minute${m === 1 ? '' : 's'}` : '', sec ? `${sec} second${sec === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
  }
  // a target lap time as it is spoken, without useless zeros: 15 seconds, 7.5 seconds, 1 minute 30 seconds
  function speakTarget(ms: number) {
    if (!(Number(ms) > 0)) return '';
    const s = ms / 1000;
    if (s >= 60 && Number.isInteger(s)) return speakSpan(ms);
    const t = String(Number(s.toFixed(3)));
    return `${t} second${t === '1' ? '' : 's'}`;
  }
  // the variables that every call about a driver has, and the ones every call has (the table in the audio editor says so)
  const EVERY_DRIVER = ['driver', 'name', 'nickname', 'callsign', 'team', 'car', 'best', 'lane', 'points', 'fuel', 'gapahead'],
    EVERY_CALL = ['track', 'record'];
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
    EVERY_DRIVER,
    EVERY_CALL,
    conditionsOf,
    ordinal,
    speakTime,
    speakGap,
    speakDiff,
    speakSpan,
    speakTarget,
    fill
  };
  root.Announcer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Announcer: typeof AnnouncerLib;
