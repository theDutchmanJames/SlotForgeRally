// One definition per kind of item. To add a field, add one line to its `fields` list;
// forms, lists and the database file pick it up automatically (old data stays valid).
// A field with unit: 'm' or 'mm' holds a length (kept in metres or millimetres). When the distance unit is feet and miles (1.27.0) it is typed in feet or inches; labelFt and hintFt are its words then.
// type: text | longtext | number | date | choice | country | image | tracklength (metres, with a calculator) | gallery (extra pictures)
// the kinds of session that are raced
const RACING = [{ sessionType: ['practice', 'race', 'heats'] }];
// a heat-based race (extra: the other conditions that must match)
const HEATED = (extra: object = {}) => [{ sessionType: ['heats'], ...extra }];
// a race that is limited by a distance (1.35.0): a race or heats set to Distance (extra: the other conditions that must match)
const DIST = (extra: object = {}) => [
  { sessionType: ['race'], raceBy: ['distance'], ...extra },
  { sessionType: ['heats'], heatBy: ['distance'], ...extra }
];
const Wx = require('./renderer/weather.js'); // the tyres, the standard settings and the hindrance table of a weather system (one place for them)
const Rally = require('./rally-schema'); // the rally fields and the kinds of record that are new in SlotForge Rally
const Tw = require('./renderer/tyrewear.js'); // the standard numbers of a tyre wear system (one place for them)
// the 12 numbers of the hindrance table of a weather system: the weather state by the kind of tyre
const WX_TABLE: object[] = [];
Wx.STATES.forEach(([state, stateName]: string[]) =>
  Wx.CLASSES.forEach((cls: string) =>
    WX_TABLE.push({
      key: Wx.HKEYS[state + '/' + cls],
      group: 'hinder',
      ui: 'cell',
      type: 'number',
      min: 0,
      default: Wx.TABLE[state][cls],
      label: `${stateName} weather, ${cls === 'dry' ? 'dry' : cls === 'inter' ? 'Intermediate' : 'Wet'} tyres (% hindered)`,
      showIf: [{ hinder: ['on'] }]
    })
  )
);
// The conditions on the track for every weather state (track temperature, air temperature, wind speed, wind direction): the Track Conditions widget shows them and the audio says them
const WX_COND: object[] = [
  {
    key: 'units',
    group: 'conditions',
    label: 'Units',
    ui: 'seg',
    type: 'select',
    default: Wx.DEFAULTS.units,
    options: [
      ['metric', 'Celsius and km/h'],
      ['imperial', 'Fahrenheit and mph']
    ],
    hint: 'The numbers below are in these units (changing the units does not convert them). A Track Conditions widget can show the other units.'
  }
];
Wx.STATES.forEach(([state, stateName]: string[]) =>
  Wx.COND_ITEMS.forEach(([item, , itemName]: string[]) =>
    WX_COND.push({
      key: Wx.CKEYS[state + '/' + item],
      group: 'conditions',
      ui: 'cell',
      type: 'number',
      ...(item === 'wind' ? { min: 0 } : item === 'dir' ? { min: 0, max: 359 } : {}),
      default: Wx.COND[state][item],
      label: `${stateName}: ${itemName.toLowerCase()}${item === 'dir' ? ' (degrees, where the wind comes from)' : ''}`,
      ...(item === 'dir' && state === 'dry' ? { hint: 'Where the wind comes from: 0 is north, 90 east, 180 south, 270 west.' } : {})
    })
  )
);
module.exports = {
  // the stages of the hall (the lap race still calls them tracks inside)
  tracks: {
    label: 'Stage',
    plural: 'Stages',
    title: ['name'],
    image: 'picture',
    card: ['type', 'laps', 'surface', 'scale'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, number of lanes, scale and surface', open: true },
      ...Rally.STAGE_GROUPS,
      { id: 'length', title: 'Length and lanes', note: 'How long the stage is, and how the lanes differ in length', open: true },
      { id: 'sectors', title: 'Sectors', note: 'Only for the lap race: parts of the stage, to say where a car was last seen' },
      { id: 'laps', title: 'Lap timing', note: 'Only for the lap race: a reference lap, faulty triggers and very slow laps' },
      { id: 'extras', title: 'Picture and notes', note: 'A picture for the lists and cards, and your own notes' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Track Sheet") the form as a sheet with a rail: the track, every lane's length, the sectors, lap timing
    rail: [
      {
        id: 'basics',
        title: 'The stage',
        open: true,
        ask: 'Its name and colour, how many lanes, and its surface.',
        icon: 'pin',
        groups: ['basics']
      },
      ...Rally.STAGE_RAIL,
      {
        id: 'length',
        title: 'Lane lengths',
        open: true,
        ask: "How long is each lane? The speed and the distance use the length of the car's own lane.",
        icon: 'gauge',
        groups: ['length']
      },
      {
        id: 'sectors',
        title: 'Sectors (lap race)',
        open: true,
        optional: true,
        ask: 'Where was a car last seen when the race ended? Name the parts of the stage in driving order.',
        icon: 'flag',
        groups: ['sectors']
      },
      { id: 'laps', title: 'Lap timing (lap race)', open: true, optional: true, ask: 'What counts as a lap in a lap race here.', icon: 'timing', groups: ['laps'] }, // prettier-ignore
      {
        id: 'extras',
        title: 'Picture and notes',
        optional: true,
        ask: 'A picture for the lists and cards, and your own notes.',
        icon: 'layers',
        groups: ['extras']
      }
    ],
    used: { entity: 'racesetups', key: 'track' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'lanes', group: 'basics', label: 'Number of lanes', type: 'number', min: 1, step: 1 },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      {
        key: 'surface',
        group: 'basics',
        label: 'Surface',
        type: 'select',
        ui: 'seg',
        default: 'tarmac',
        options: [
          ['gravel', 'Gravel'],
          ['tarmac', 'Tarmac'],
          ['snow', 'Snow'],
          ['mixed', 'Mixed']
        ]
      },
      {
        key: 'colour',
        group: 'basics',
        label: 'Colour',
        type: 'color',
        optional: true,
        hint: 'The colour that marks this stage on every screen. Empty: the colour of its number in the rally.'
      },
      ...Rally.STAGE_FIELDS,
      {
        key: 'length',
        group: 'length',
        label: 'Length (metres)',
        labelFt: 'Length (feet)',
        unit: 'm',
        type: 'tracklength',
        optional: true,
        optionalMark: false, // (2.4.0: the sheet says "Missing" when it is empty; "(optional)" beside it said the opposite)
        hint: 'A loop: one lap. A crossover: one lane. From start to finish: the whole stage. With the Lane length modifier below it is that of the outside lane.'
      },
      {
        key: 'laneModifier',
        group: 'length',
        label: 'Lane length modifier',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'None: every lane has the track length'],
          ['bends', 'Calculated from the bends (loop, or enter the full turns)'],
          ['measured', 'Measured: I enter the length of every lane']
        ],
        optional: true,
        hint: "The lanes of a track are not equally long. The speed uses the length of the car's own lane."
      },
      {
        key: 'outsideLane',
        group: 'length',
        label: 'The track length is that of',
        type: 'select',
        default: 'last',
        options: [
          ['last', 'The last lane (the outside lane)'],
          ['first', 'The first lane (the outside lane)']
        ],
        optional: true,
        showIf: [{ laneModifier: ['bends'] }]
      },
      {
        key: 'laneSpacing',
        group: 'length',
        label: 'Distance between the lanes (millimetres, centre to centre)',
        labelFt: 'Distance between the lanes (inches, centre to centre)',
        unit: 'mm',
        type: 'number',
        min: 0,
        default: 100,
        optional: true,
        showIf: [{ laneModifier: ['bends'] }],
        hint: 'Each lane further in is 2 \u00d7 \u03c0 (about 6.3) times this distance shorter for every full turn of the track: 100 mm gives 0.63 m shorter per lane on a loop.',
        hintFt:
          'Each lane further in is 2 \u00d7 \u03c0 (about 6.3) times this distance shorter for every full turn of the track: 4 inches gives about 2 feet shorter per lane on a loop.'
      },
      {
        key: 'netTurns',
        group: 'length',
        label: 'Full turns the track makes (left bends minus right bends)',
        type: 'number',
        min: 0,
        step: 1,
        default: 1,
        optional: true,
        showIf: [{ laneModifier: ['bends'] }],
        hint: 'It is the angle of the bends that counts, not how many there are: a circuit that does not cross itself is 1 turn, whatever the mix of left and right bends. 0 is a figure-eight (all lanes equally long), 2 is for instance two loops the same way round that cross over each other with a bridge.'
      },
      {
        key: 'laneLengths',
        group: 'length',
        label: 'Length of every lane (metres), lane 1 first',
        labelFt: 'Length of every lane (feet), lane 1 first',
        unit: 'm',
        type: 'numberlist',
        default: '',
        optional: true,
        showIf: [{ laneModifier: ['measured'] }],
        hint: 'One number per lane, separated by commas, with a dot for decimals: for example 15.4, 15.8, 16.2. Use this when the lanes swap sides, the spacing is not the same everywhere, or you measured them.',
        hintFt:
          'One number per lane, separated by commas, with a dot for decimals: for example 50.5, 51.8, 53.1. Use this when the lanes swap sides, the spacing is not the same everywhere, or you measured them.'
      },
      {
        key: 'sectors',
        group: 'sectors',
        label: 'Number of sectors',
        type: 'number',
        min: 0,
        max: 12,
        step: 1,
        optional: true,
        hint: 'Sector 1 starts at the timing line, and the sectors follow in the order the cars drive them. When a race ends before every car has finished (the lead car finished, or the Race Director stopped it), the review before Finalize lets you say in which sector each car that did not finish was last seen: of two cars with the same laps, the one in the later sector ranks higher. Empty, 0 or 1 = no sectors.'
      },
      {
        key: 'sectorNames',
        group: 'sectors',
        label: 'Names of the sectors (optional)',
        type: 'text',
        optional: true,
        hint: 'One name per sector, in driving order, separated by commas: Start straight, Hairpin, Back straight. A sector without a name is called Sector 3 and so on.'
      },
      {
        key: 'targetLap',
        group: 'laps',
        label: 'Fuel reference lap time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        optional: true,
        hint: 'A typical clean lap on this track. Used by the Track target calculation in App Settings and by setup previews. It never rejects, slows or otherwise changes a measured lap. Leave empty when this track has no reference yet.'
      },
      {
        key: 'minLap',
        group: 'laps',
        label: 'Minimum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A crossing sooner than this after the last one is ignored (faulty trigger).'
      },
      {
        key: 'maxLap',
        group: 'laps',
        label: 'Maximum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A slower lap still counts as a lap, but not for best laps and records.'
      },
      {
        key: 'deslotTime',
        group: 'laps',
        label: 'Deslot time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A lap slower than this counts as a deslot. In a race with a Damage System a deslot gives the car damage points (set under Race Setup > Damage Systems). Empty or 0 = no automatic deslots.'
      },
      { key: 'picture', group: 'extras', label: 'Picture', type: 'image', optional: true },
      { key: 'notes', group: 'extras', label: 'Notes', type: 'longtext', optional: true }
    ]
  },
  slotcars: {
    label: 'Slot car',
    plural: 'Slotcars',
    title: ['brand', 'manufacturer', 'model'],
    image: 'picture',
    gallery: 'extraPictures',
    card: ['scale', 'motor', 'tyres', 'lapsDriven'], // (1.30.0: the Statistics folder has the service interval, Laps Driven, Laps Since Last Interval, Last Serviced and (in the form) the Mileage)
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    // (2.4.0, "Build Sheet") the form as a Tech Sheet: the car, motor and gearing, pictures, service
    rail: [
      {
        id: 'basics',
        title: 'The car',
        open: true,
        ask: 'What it is and how it looks: this is how it shows on the grid and the screens.',
        icon: 'car',
        groups: ['basics']
      },
      Rally.CAR_RAIL,
      {
        id: 'technical',
        title: 'Motor and gearing',
        open: true,
        ask: 'What is fitted, and how the race systems treat this car.',
        icon: 'gauge',
        groups: ['technical']
      },
      {
        id: 'pictures',
        title: 'Pictures',
        ask: 'The main picture, and more of the chassis and parts.',
        icon: 'layers',
        groups: ['pictures']
      },
      {
        id: 'stats',
        title: 'Service',
        ask: 'How often the car needs a look, the laps it has driven, and its best laps.',
        icon: 'garage',
        groups: ['stats']
      }
    ],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Brand, manufacturer, model and scale', open: true },
      Rally.CAR_GROUP,
      { id: 'technical', title: 'Technical details', note: 'Motor, tyres, gearing and weight', open: true },
      { id: 'pictures', title: 'Pictures', note: 'The main picture, and more pictures of the chassis and parts' },
      {
        id: 'stats',
        title: 'Statistics',
        note: 'The service interval, the services done, and the laps, mileage, wins and best laps counted from your races'
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Class',
        type: 'ref',
        ref: 'raceclasses',
        createClass: true,
        blank: 'No class selected',
        hint: 'Label this car, for example GT3 or Prototype. Choose a class or create one here. Multi-Class setups list the classes used by your slotcars, then assign drivers to them. On Home, a driver can only choose a car in their assigned class.'
      },
      { key: 'brand', group: 'basics', label: 'Brand', type: 'text' },
      { key: 'manufacturer', group: 'basics', label: 'Manufacturer', type: 'text' },
      { key: 'model', group: 'basics', label: 'Model', type: 'text' },
      { key: 'number', group: 'basics', label: 'Race number', type: 'text', maxLength: 3, optional: true },
      {
        key: 'colour',
        group: 'basics',
        label: 'Body colour',
        type: 'color',
        optional: true,
        hint: 'The colour of the car when it is drawn on its card.'
      },
      {
        key: 'availability',
        group: 'basics',
        label: 'Can it race?',
        type: 'select',
        default: '',
        options: [
          ['', 'Available'],
          ['Kept for one driver', 'Kept for one driver'],
          ['Out for repair', 'Out for repair']
        ]
      },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      ...Rally.CAR_FIELDS,
      { key: 'motor', group: 'technical', label: 'Motor', type: 'text' },
      { key: 'tyres', group: 'technical', label: 'Tyres', type: 'text' },
      {
        key: 'tyreCompound',
        group: 'technical',
        label: 'Tyre choice (for the Weather System)',
        type: 'select',
        default: Wx.DEFAULT_TYRE,
        options: Wx.TYRES.map((t: SF.TyreDef) => [t.code, `${t.name} (${t.code})`]),
        hint: 'The tyre this car races on (when the track is dry, in a race with a Weather System). There a pit stop changes it to Wet (or Intermediate) when it rains, and back to this one when the track is dry again. The Race Director can give a car another tyre during any race (in the Tyre Change folder), for that race only or here too.'
      },
      {
        key: 'damageFactor',
        group: 'technical',
        label: 'Damage factor (for the Damage System)',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: '1 = like the other cars. A fragile car collects damage points faster (1.5: half as many again), a sturdy one slower (0.5); 0 = it never takes damage. Only used in a race with a Damage System.'
      },
      {
        key: 'failureFactor',
        group: 'technical',
        label: 'Failure factor (for Car Failures)',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: '1 = like the other cars. A tired old car has more failures (2: twice the chance of every failure), a reliable one fewer (0.5); 0 = it never has a failure. Only used in a race with a Damage System that has Car Failures switched on.'
      },
      { key: 'gearing', group: 'technical', label: 'Gearing', type: 'text' },
      { key: 'weight', group: 'technical', label: 'Weight', type: 'text' },
      { key: 'picture', group: 'pictures', label: 'Main picture', type: 'image', optional: true },
      { key: 'extraPictures', group: 'pictures', label: 'More pictures (chassis, parts list…)', type: 'gallery', optional: true },
      {
        key: 'serviceInterval',
        group: 'stats',
        label: 'Service Interval',
        type: 'number',
        min: 1,
        step: 1,
        optional: true,
        hint: 'The number of laps after which this car needs servicing. Leave it empty for no service interval.'
      },
      {
        key: 'lapsDriven',
        group: 'stats',
        label: 'Laps Driven',
        type: 'number',
        min: 0,
        step: 1,
        default: 0,
        hint: 'Every lap saved with this car is counted from your races. You can also type the number yourself, for example for an old car that has driven laps already: it counts on from there. Laps Since Last Interval and the mileage do not change with it.'
      },
      {
        key: 'lapsSinceService',
        group: 'stats',
        label: 'Laps Since Last Interval',
        type: 'number',
        automatic: true,
        reset: true,
        hint: 'The laps saved with this car since it was last serviced. Press Reset when you have serviced the car: the count starts again at 0 (when you save).'
      },
      {
        key: 'serviceDate',
        group: 'stats',
        label: 'Last Serviced',
        type: 'datetime',
        automatic: true,
        hint: 'The day you pressed Reset (Never until then).'
      },
      {
        key: 'servicesDone',
        group: 'stats',
        label: 'Services Done',
        type: 'number',
        automatic: true,
        hint: 'How many times you pressed Reset when you saved. A car that was serviced before this count existed counts as 1.'
      }
    ]
  },
  drivers: {
    label: 'Driver',
    plural: 'Drivers',
    title: ['name'],
    image: 'avatar',
    card: ['nickname', 'callsign', 'flag'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, nickname and the three-letter callsign', open: true },
      { id: 'virtualrival', title: 'Virtual Rival', note: 'The recorded sequence loaded when this virtual driver is selected', open: true },
      { id: 'personal', title: 'Personal details', note: 'Date of birth and country flag', open: true },
      { id: 'avatar', title: 'Avatar', note: 'The picture on driver cards and timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Driver Sheet") the form as a sheet with a rail; its record from the saved results goes on top
    rail: [
      {
        id: 'basics',
        title: 'The driver',
        open: true,
        ask: 'How the name shows on the grid and the timing screens.',
        icon: 'driver',
        groups: ['basics']
      },
      {
        id: 'personal',
        title: 'Personal',
        open: true,
        ask: 'For the flag on the screens and the birthday on Home.',
        icon: 'flag',
        groups: ['personal']
      },
      {
        id: 'avatar',
        title: 'Helmet and picture',
        open: true,
        ask: 'The picture on driver cards and timing screens.',
        icon: 'layers',
        groups: ['avatar']
      },
      {
        id: 'virtualrival',
        title: 'Virtual Rival',
        optional: true,
        open: true,
        ask: 'The recorded sequence loaded when this virtual driver is selected.',
        icon: 'bolt',
        groups: ['virtualrival']
      }
    ],
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'nickname', group: 'basics', label: 'Nickname', type: 'text' },
      {
        key: 'callsign',
        group: 'basics',
        label: 'Callsign',
        type: 'text',
        maxLength: 3,
        uppercase: true,
        hint: 'Three letters for the timing screens, for example ANN.'
      },
      {
        key: 'color',
        group: 'basics',
        label: 'Colour',
        type: 'color',
        optional: true,
        hint: 'The colour of this driver on their card and helmet in the Database.'
      },
      {
        key: 'retired',
        group: 'basics',
        label: 'Still racing?',
        type: 'select',
        default: '',
        options: [
          ['', 'Racing'],
          ['retired', 'Retired: kept in the results, not offered for a race']
        ]
      },
      {
        key: 'driverType',
        group: 'basics',
        label: 'Driver type',
        type: 'select',
        default: 'human',
        options: [
          ['human', 'Human'],
          ['virtual', 'Virtual']
        ],
        hint: 'Choose a virtual driver in a Home lane row, then choose its Rival Setup instead of a car. Its replay ignores sensor input. Use a separate identity to keep human records unchanged.'
      },
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class (physical racing)',
        type: 'ref',
        ref: 'raceclasses',
        showIf: [{ driverType: ['human', ''] }],
        hint: 'Used by Multi-Class Systems that assign classes by driver. Virtual replays do not earn class points.'
      },
      {
        key: 'virtualRivalSystem',
        group: 'virtualrival',
        label: 'Virtual Rival System',
        type: 'ref',
        ref: 'virtualrivalsystems',
        showIf: [{ driverType: ['virtual'] }],
        hint: 'Selecting this driver on Home loads this system. Create or edit systems under Race Setup > Virtual Rival Systems.'
      },
      { key: 'dateOfBirth', group: 'personal', label: 'Date of birth', type: 'date' },
      { key: 'flag', group: 'personal', label: 'Country flag', type: 'country' },
      ...Rally.DRIVER_FIELDS,
      { key: 'avatar', group: 'avatar', label: 'Avatar', type: 'image' }
    ]
  },
  // Teams (1.8.0): a group of drivers with a name and a picture. A driver can be in more than one team. A team races in a lane, or in a heat, instead of a single driver.
  teams: {
    label: 'Team',
    plural: 'Teams',
    title: ['name'],
    image: 'picture',
    card: ['drivers'],
    groups: [
      { id: 'basics', title: 'Basics', note: 'The name and the drivers of the team', open: true },
      { id: 'picture', title: 'Picture', note: 'The team picture on the timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Team Sheet") the form as a sheet with a rail
    rail: [
      {
        id: 'basics',
        title: 'The team',
        open: true,
        ask: 'The name, the drivers and the class of the team.',
        icon: 'users',
        groups: ['basics']
      },
      {
        id: 'picture',
        title: 'Team picture',
        open: true,
        ask: 'The team picture on the timing screens.',
        icon: 'layers',
        groups: ['picture']
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class',
        type: 'ref',
        ref: 'raceclasses',
        blank: 'Choose on Home',
        hint: 'Used by Multi-Class Systems that assign classes by team.'
      },
      { key: 'name', group: 'basics', label: 'Team name', type: 'text' },
      {
        key: 'drivers',
        group: 'basics',
        label: 'Drivers of the team',
        type: 'members',
        ref: 'drivers',
        hint: 'In the order they take their turn. A driver can be in more than one team.'
      },
      { key: 'picture', group: 'picture', label: 'Team picture', type: 'image' }
    ]
  },
  racesetups: {
    label: 'Race setup',
    plural: 'Race setups',
    title: ['name'],
    extra: false,
    linked: false,
    // short list view, and grid cards that show the picture of the setup's track ('@limit' = laps or time, worked out by the screen)
    list: ['name', 'track', 'sessionType', '@limit'],
    card: ['sessionType', 'track', '@limit'],
    imageFrom: 'track',
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'session', title: 'Session', note: 'Name, kind of session and track', open: true, bare: true },
      { id: 'length', title: 'Length', note: 'When the race is over, and who wins', open: true },
      { id: 'heats', title: 'Heats', note: 'Who races, how the heats are planned and when they start', open: true },
      { id: 'scoring', title: 'Points and finals', note: 'How the heats are added up, and the finals after them', open: true },
      { id: 'lights', title: 'Start lights', note: 'All five on, then out after a random wait between these two times', open: true },
      {
        id: 'start',
        title: 'The first lap and a red flag',
        note: 'What the first lap counts as, and what happens when the race is stopped',
        open: true
      },
      { id: 'call', title: 'Track Call', note: 'What happens when a driver presses the call button, and the track power then', open: true },
      { id: 'rules', title: 'Race systems', note: 'A system for each part of the rules' },
      { id: 'screens', title: 'Screen and sound', note: 'Timing Page layouts and the Audio Set' },
      { id: 'trackmate', title: 'Timing hardware', note: 'Track power at the start; Track Call is set in Start and flags' }
    ],
    // The form of a race setup has a rail (1.71.0, renderer/railform.js): the sections that the person sees, in this order. A section is made of one or more of the groups above. ask: what the section answers, shown while it is open; icon: the picture on its row; open: open when the form opens;
    // optional: it is listed under "Only if you need it". Nothing here changes where a setting is stored: a setting still says which group it is in.
    rail: [
      {
        id: 'race',
        title: 'The race',
        ask: 'What kind of race, where, and how long?',
        icon: 'racesetups',
        open: true,
        groups: ['session', 'length']
      },
      {
        id: 'heats',
        title: 'Heats',
        ask: 'Who races together, and how are the heats added up?',
        icon: 'layers',
        open: true,
        groups: ['heats', 'scoring']
      },
      {
        id: 'start',
        title: 'Start and flags',
        ask: 'How does the race start, and what do a red flag and Track Call do?',
        icon: 'board',
        open: true,
        groups: ['lights', 'start', 'call']
      },
      {
        id: 'rules',
        title: 'Race systems',
        ask: 'Which systems does this race use?',
        icon: 'shield',
        groups: ['rules']
      },
      { id: 'screens', title: 'Screen and sound', ask: 'What do the race screens show and say?', icon: 'screen', groups: ['screens'] },
      {
        id: 'advanced',
        title: 'Timing hardware',
        ask: 'Track power at the start.',
        icon: 'sliders',
        optional: true,
        groups: ['trackmate']
      }
    ],
    // showIf: the field is shown when ANY listed condition matches (each condition: all its keys match).
    fields: [
      { key: 'name', group: 'session', label: 'Name', type: 'text', placeholder: 'Name this race setup' },
      {
        key: 'sessionType',
        group: 'session',
        label: 'Session type',
        ask: 'Kind of session',
        ui: 'kind',
        type: 'select',
        default: 'race',
        options: [
          ['practice', 'Free practice'],
          ['race', 'Race'],
          ['heats', 'Heat-based race'],
          ['solo', 'Solo']
        ],
        hint: 'Each kind shows only its own settings. Heats are races too, raced in heats.'
      },
      {
        key: 'track',
        group: 'session',
        label: 'Track',
        type: 'ref',
        ref: 'tracks',
        featured: true,
        hint: 'Its lanes are the lanes of the race.'
      },
      {
        key: 'soloSwitch',
        group: 'session',
        label: 'Which lane the car is on',
        ui: 'seg',
        type: 'select',
        default: 'button',
        options: [
          ['button', 'Switch lane button'],
          ['auto', 'By itself']
        ],
        showIf: [{ sessionType: ['solo'] }],
        hint: 'Solo: one driver and one car, on any lane. Switch lane button: you press it when you move the car (the Track Call button, Tab, or Switch lane on the race page). By itself: the lane whose sensor sees the car (the button still works). A lap never runs across a switch: the first crossing on the new lane starts a new lap.'
      },
      {
        key: 'rotation',
        group: 'heats',
        label: 'Rotation setup',
        type: 'ref',
        ref: 'rotationsetups',
        blank: 'None: plan the heats from the settings below',
        showIf: HEATED(),
        hint: 'A heat plan that you made yourself in Race Setup > Rotation Setups: which participant races in which heat and in which lane. With one chosen, the settings that plan the heats (up to "Who races together") are not used. Everything about how the result is counted still is.'
      },
      {
        key: 'participants',
        group: 'heats',
        label: 'The heats are raced by',
        ui: 'seg',
        type: 'select',
        default: 'drivers',
        options: [
          ['drivers', 'Drivers'],
          ['teams', 'Teams']
        ],
        showIf: [{ sessionType: ['heats'], rotation: [''] }],
        hint: 'Teams are made under Database > Teams. On Home you choose a team and a car for every team, and the drivers of a team take turns, one driver in every heat. With a rotation setup the rotation says whether the participants are drivers or teams.'
      },
      {
        key: 'teamDriver',
        group: 'heats',
        label: 'Which driver of a team drives a heat',
        ui: 'seg',
        type: 'select',
        default: 'order',
        options: [
          ['order', 'In turn'],
          ['random', 'By lot'],
          ['chosen', 'I choose']
        ],
        showIf: HEATED(),
        hint: 'In turn follows the order of the team in the database. By lot picks the driver who drove the fewest heats. I choose lets you pick before every heat (the next one in turn is suggested). Only used when the participants are teams.'
      },
      {
        key: 'heatPlan',
        group: 'heats',
        label: 'How the heats are planned',
        ui: 'cards',
        type: 'select',
        default: 'manual',
        options: [
          ['manual', 'A number I choose', 'You set how many heats there are.'],
          ['perdriver', 'Same for every driver', 'You set how many heats each driver races.'],
          ['roundrobin', 'Everyone meets everyone', 'Round robin: every pair of drivers races together.'],
          ['rotation', 'Every lane once', 'Every driver races once in every lane.']
        ],
        showIf: HEATED({ rotation: [''] }),
        hint: 'The plan is shown on the Home tab before you start, and that is the plan that is raced.'
      },
      {
        key: 'heats',
        group: 'heats',
        label: 'Number of heats',
        type: 'number',
        default: 3,
        showIf: HEATED({ rotation: [''], heatPlan: ['manual'] }),
        hint: 'The drivers are spread over the heats, so every driver races about the same number of heats: if the heats do not divide evenly over the drivers, some drivers race one heat more (the Home tab shows who).'
      },
      {
        key: 'heatsEach',
        group: 'heats',
        label: 'Heats per driver',
        type: 'number',
        default: 3,
        min: 1,
        showIf: HEATED({ rotation: [''], heatPlan: ['perdriver'] }),
        hint: 'Every driver races exactly this many heats. The number of heats follows: with 7 drivers on 4 lanes and 3 heats each there are 6 heats (21 places), some of them with one car fewer.'
      },
      {
        key: 'heatEven',
        group: 'heats',
        label: 'Give everyone the same number of heats',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED({ rotation: [''], heatPlan: ['roundrobin'] }),
        hint: 'Off: the fewest heats that make every pair meet. A round robin often gives some drivers one heat more than others, and the overall result adds the heats up. On adds a few heats until everyone has raced as many as the busiest driver.'
      },
      {
        key: 'breakSeconds',
        group: 'heats',
        label: 'Break between heats (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED(),
        hint: 'After a heat the race waits this long before the next heat can start, and counts down on the race screen (the Race Info widget and the phone page show "next heat in 1:30"). 0 is no break timer: the race just waits until you press Start, as before. Start (or Space) always starts the next heat at once, also during the break.'
      },
      {
        key: 'breakAuto',
        group: 'heats',
        label: 'The start lights begin by themselves when the break is over',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: you press Start for the next heat. Only used when there is a break (above). On runs the same start as pressing Start: the pre-race call (if the race has an audio set) and the lights. Stop still ends the race.'
      },
      {
        key: 'raceBy',
        group: 'length',
        label: 'The race is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['race'] }],
        hint: 'Time: every car finishes on its next crossing of the line after the time is up (that lap still counts), and the most laps wins (with equal laps, the lowest total time). Distance needs the lane lengths of the track (Database > Tracks): a car in a shorter lane drives more laps.'
      },
      {
        key: 'heatBy',
        group: 'length',
        label: 'Each heat is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: HEATED(),
        hint: 'Time: every heat runs for the same time. Distance needs the lane lengths of the track (Database > Tracks): a car in a shorter lane drives more laps.'
      },
      {
        key: 'laps',
        group: 'length',
        label: 'Number of laps',
        type: 'number',
        default: 10,
        showIf: [{ sessionType: ['race'], raceBy: ['laps', ''] }, ...HEATED({ heatBy: ['laps'] })]
      },
      {
        key: 'distance',
        group: 'length',
        label: 'Distance of the race (metres)',
        labelFt: 'Distance of the race (feet)',
        unit: 'm',
        type: 'number',
        default: 100,
        min: 1,
        showIf: DIST(),
        hint: 'What every car drives (in a heat race: every heat). The laps follow from the length of the lane: a lane of 10 m drives 10 laps for 100 m. The race ends for a car at the line it crosses after it has driven the distance.'
      },
      {
        key: 'distanceRound',
        group: 'length',
        label: 'A distance that is not a whole number of laps',
        type: 'select',
        default: 'up',
        showIf: DIST(),
        options: [
          ['up', 'Drive on to the line after it (at least the distance)'],
          ['nearest', 'Round to the nearest lap (a little more or less than the distance)']
        ],
        hint: 'A car is only seen when it crosses the line, so it drives whole laps. At least the distance: 100 m on a lane of 10.5 m is 10 laps (105 m). The nearest lap: 9.52 laps is 10 laps, and 9.4 laps is 9.'
      },
      {
        key: 'distanceMax',
        group: 'length',
        label: 'The race may take at most (minutes, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: DIST(),
        hint: 'A safety net: when the time is up every car finishes at its next crossing of the line, and the cars are ranked by the distance they have driven. 0 means the race lasts until the distance is driven.'
      },
      {
        key: 'duration',
        group: 'length',
        label: 'Duration (minutes)',
        type: 'number',
        default: 5,
        showIf: [{ sessionType: ['race'], raceBy: ['time'] }, ...HEATED({ heatBy: ['time'] })]
      },
      {
        key: 'compareBy',
        group: 'length',
        label: 'Cars are compared by',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['race'], raceBy: ['time'] }, ...HEATED({ heatBy: ['time'] })],
        hint: 'Laps: the car with the most laps wins. Distance: the car that drove the furthest wins (laps times the length of the lane, so every lane needs a length in the Database), which is fair when the lanes differ. With the same laps or distance, the shortest time wins.'
      },
      {
        key: 'endRule',
        group: 'length',
        label: 'The race ends',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'all',
        options: [
          ['all', 'When every car has finished'],
          ['leader', 'When the leader has finished']
        ],
        showIf: [{ sessionType: ['race'], raceBy: ['laps', 'distance', ''] }, ...HEATED({ heatBy: ['laps', 'distance'] })]
      },
      {
        key: 'resultBy',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'laps', 'time'],
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Most laps', 'The total laps over the heats that count.'],
          ['points', 'Most points', 'Points for the position in every heat.'],
          ['time', 'Lowest total time', 'The shortest time over the heats that count (for the laps or the distance of the heats).']
        ],
        showIf: HEATED({ heatBy: ['laps', 'distance', ''] }),
        hint: 'Lowest total time is for the laps or the distance of the heats (the winner of a heat is the first to finish); a heat that is not finished ranks below the finished ones, by laps. Most laps is not for heats by distance: choose total time or points. How the heats are added up, and what decides a tie, is set below.'
      },
      {
        key: 'resultByTime',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'lapstime', 'laps'],
        type: 'select',
        default: 'lapstime',
        options: [
          [
            'lapstime',
            'Most laps, then total time',
            'The most laps (or the furthest distance) over the heats; with equal laps, the lowest total time.'
          ],
          ['laps', 'Most laps', 'Only the laps count. A tie is decided by the setting below.'],
          ['points', 'Most points', 'Points for the position in every heat.']
        ],
        showIf: HEATED({ heatBy: ['time'] }),
        hint: 'Heats of a set time. The driver with the most laps (or the furthest distance) over the heats wins, and only when those are equal does the lowest total time decide. Most points: every heat gives points for the position. A tie in Most laps is decided by the setting A tie is decided by. How the heats are added up is set below.'
      },
      {
        key: 'unfinished',
        group: 'scoring',
        label: 'A heat that is not finished',
        type: 'select',
        default: 'below',
        options: [
          ['below', 'The driver ranks below the drivers who finished (by laps)'],
          ['estimate', 'The finish time is estimated from the average lap of the driver']
        ],
        showIf: HEATED({ heatBy: ['laps'], resultBy: ['time'] }),
        hint: 'A heat can end before every car has finished its laps (the race ends when the lead car finishes, you stop it, or a car runs out of fuel). Ranks below: a driver who did not finish every heat that counts is ranked after those who did, by laps. Estimated: the time the driver still needed is the laps that were left at their own average lap, and that estimated time counts like any other (it is marked as an estimate). A car without a lap, that ran out of fuel or that is disqualified has no estimate and ranks below.'
      },
      {
        key: 'points',
        group: 'scoring',
        label: 'Points per position',
        ui: 'boxes',
        type: 'numberlist',
        default: '10, 8, 6, 5, 4, 3, 2, 1',
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'One box for each position, 1st first. For example 10, 8, 6 gives the winner of a heat 10 points, the second 8 and the third 6. Positions further down get nothing. Use + and - to add or take away a position.'
      },
      {
        key: 'fastestBonus',
        group: 'scoring',
        label: 'Bonus points for the fastest lap of a heat',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'The driver with the fastest lap of a heat gets these extra points in that heat (0 is no bonus). The bonus is part of the points of the heat, so it also counts when you drop the worst heat or count only the best heats.'
      },
      {
        key: 'countBy',
        group: 'scoring',
        label: 'How the heats are added up',
        ui: 'seg',
        type: 'select',
        default: 'total',
        options: [
          ['total', 'Total'],
          ['average', 'Average'],
          ['best', 'Best heats']
        ],
        showIf: HEATED(),
        hint: 'Total: a driver who races a heat more has an advantage. Average is fair when drivers race a different number of heats (the Home tab shows when they do). Best heats: every driver counts the best few of their heats (you choose how many below), so a bad heat does not matter.'
      },
      {
        key: 'bestHeats',
        group: 'scoring',
        label: 'Heats that count',
        type: 'number',
        default: 2,
        min: 1,
        showIf: HEATED({ countBy: ['best'] }),
        hint: 'The best heats of every driver that count: the best by laps (or by points, for a result by points). A driver who raced fewer heats than this has them all counted, which is less than the others.'
      },
      {
        key: 'dropWorst',
        group: 'scoring',
        label: 'Drop the worst heat',
        ask: 'Drop the worst heat of every driver',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: every heat counts. On takes away the worst heat of every driver who raced at least two heats, before the rest is counted. A worse heat is one with fewer laps (or fewer points). It is fairest when everybody races the same number of heats.'
      },
      {
        key: 'tieBreak',
        group: 'scoring',
        label: 'A tie is decided by',
        type: 'select',
        default: 'default',
        options: [
          ['default', 'The other measure (laps or points), then the fastest lap'],
          ['bestlap', 'The fastest lap first'],
          ['wins', 'The most heat wins first'],
          ['time', 'The lowest total time first']
        ],
        showIf: HEATED(),
        hint: 'Drivers with the same result are put in this order. The lowest total time is the time of the heats that count, which is only fair for drivers who drove the same number of laps. If they are still equal, the other things follow in the order of the standard.'
      },
      {
        key: 'finals',
        group: 'scoring',
        label: 'Finals after the heats',
        ui: 'seg',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'None'],
          ['a', 'A final'],
          ['ab', 'A and B final']
        ],
        showIf: HEATED(),
        hint: 'None: the heats are the race. After the last heat the best drivers race a final, with as many drivers as the track has lanes. A B final is the next group and is raced before the A final. The best-placed driver chooses a lane first. Who is in a final is only known after the heats, so the Home tab shows a note and no names.'
      },
      {
        key: 'finalMode',
        group: 'scoring',
        label: 'What the finals decide',
        type: 'select',
        default: 'places',
        options: [
          ['places', 'The finals decide the final places: the heat result only decides who is in which final'],
          ['added', 'The result of the final is added to the heat result']
        ],
        showIf: HEATED({ finals: ['a', 'ab'] }),
        hint: 'The first: the final A decides places 1 to 4 (or as many as the track has lanes), the B final the places after them, the others follow in the order of the heats. The second: what a driver scores in the final (laps, or points from the same list as a heat) is added to the result of the heats. It is not averaged and never dropped. In both cases the drivers of the A final stay above the drivers of the B final.'
      },
      {
        key: 'finalLaps',
        group: 'scoring',
        label: 'Laps in a final (0 = as many as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['laps'], finals: ['a', 'ab'] }),
        hint: 'Every final has this many laps. 0 is the same number of laps as a heat.'
      },
      {
        key: 'finalDuration',
        group: 'scoring',
        label: 'Duration of a final in minutes (0 = as long as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['time'], finals: ['a', 'ab'] }),
        hint: 'Every final runs this long. 0 is the same time as a heat.'
      },
      {
        key: 'finalDistance',
        group: 'scoring',
        label: 'Distance of a final (metres, 0 = the same as a heat)',
        labelFt: 'Distance of a final (feet, 0 = the same as a heat)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['distance'], finals: ['a', 'ab'] }),
        hint: 'Every final drives this distance, in the way the lanes drive it in a heat. 0 is the same distance as a heat.'
      },
      {
        key: 'lightsMin',
        group: 'lights',
        label: 'Out after at least (seconds)',
        type: 'number',
        default: 1,
        showIf: RACING,
        hint: 'After the start the lights follow the flags: green, yellow, red.'
      },
      {
        key: 'lightsMax',
        group: 'lights',
        label: 'Out after at most (seconds)',
        type: 'number',
        default: 5,
        showIf: RACING,
        hint: 'A new random wait between the two, every start.'
      },
      {
        key: 'redFlagSeconds',
        group: 'start',
        label: 'Time added per car after a red flag (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        max: 3600,
        showIf: RACING,
        hint: 'Always on: a lap interrupted by Red still counts for race distance and order, but is automatically invalid and cannot count as a Personal Best or Track Record. Set an optional number of seconds to add to every active car’s result when Red is called. Measured lap times and the race-duration clock stay unchanged. 0 adds no time.'
      },
      {
        key: 'restartAfterRed',
        group: 'start',
        label: 'After a red flag',
        type: 'select',
        default: 'countdown',
        options: [
          ['resume', 'Start immediately'],
          ['countdown', 'Countdown Timer']
        ],
        showIf: RACING
      },
      {
        key: 'firstLap',
        group: 'start',
        label: 'The first lap',
        type: 'select',
        default: 'skip',
        options: [
          ['skip', 'Formation Lap — starts timing only'],
          ['count', 'First Trigger counts as a lap']
        ],
        showIf: RACING
      },
      {
        key: 'trackCallAction',
        group: 'call',
        label: 'When a driver presses the call button',
        type: 'select',
        default: 'yellowred',
        options: [
          ['yellowred', 'Yellow, then Red'],
          ['yellow', 'Yellow flag'],
          ['red', 'Red flag'],
          ['power', 'Track power'],
          ['none', 'Disabled']
        ],
        hint: 'This applies to the Trackmate and Arduino Track Call buttons, and the central call of a SlotForge Mega, Nano or Uno. Yellow, then Red uses a second press within the window below.'
      },
      {
        key: 'trackCallYellowPower',
        group: 'call',
        label: 'Track power during Yellow',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ trackCallAction: ['yellow', 'yellowred'] }]
      },
      {
        key: 'trackCallRedPower',
        group: 'call',
        label: 'Track power during Red',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ trackCallAction: ['red', 'yellowred'] }]
      },
      {
        key: 'trackcallWindow',
        group: 'call',
        label: 'Yellow then Red — second-press window (seconds)',
        type: 'number',
        default: 3,
        min: 0.1,
        showIf: [{ trackCallAction: ['yellowred'] }]
      },
      {
        key: 'fuelRules',
        group: 'rules',
        label: 'Fuel System',
        type: 'ref',
        ref: 'fuelrules',
        blank: 'No fuel',
        tone: 'fuel',
        showIf: RACING
      },
      {
        key: 'penaltySystem',
        group: 'rules',
        label: 'Penalty System',
        type: 'ref',
        ref: 'penaltysystems',
        blank: 'No penalties',
        tone: 'penalty',
        showIf: RACING
      },
      {
        key: 'damageSystem',
        group: 'rules',
        label: 'Damage System',
        type: 'ref',
        ref: 'damagesystems',
        blank: 'No damage',
        tone: 'damage',
        showIf: [{ sessionType: ['race', 'heats'] }],
        hint: 'Damage points, and the stop in the pits that repairs them. Make damage systems under Race Setup > Damage Systems. Only for races (a number of laps or a duration), not for practice. Penalty points for a late or an early stop need a Penalty system above.'
      },
      {
        key: 'tyreWear',
        group: 'rules',
        label: 'Tyre Wear System',
        type: 'ref',
        ref: 'tyrewearsystems',
        blank: 'No tyre wear',
        tone: 'tyrewear',
        showIf: RACING,
        hint: 'Tyres that wear out during the race and a fresh set in every pit stop. Every heat starts on fresh tyres.'
      },
      {
        key: 'weather',
        group: 'rules',
        label: 'Weather System',
        type: 'ref',
        ref: 'weathersystems',
        blank: 'No weather',
        tone: 'weather',
        showIf: [{ sessionType: ['race', 'heats'] }],
        hint: 'A spell of rain with a forecast, and tyres to change in the pits. Make weather systems under Race Setup > Weather Systems. Only for races (a number of laps or a duration), not for practice. Hindering the cars needs a Fuel system above; the tyres and the penalty points do not.'
      },
      {
        key: 'multiClass',
        group: 'rules',
        label: 'Multi-Class System',
        type: 'ref',
        ref: 'multiclasssystems',
        blank: 'Off — one overall classification',
        showIf: RACING,
        hint: 'Separate class positions and points alongside the overall race. Assign each entry on Home. Locked while racing.'
      },
      {
        key: 'rulePlugin',
        group: 'rules',
        showIf: RACING,
        label: 'Plugin race rules',
        type: 'select',
        default: '',
        options: [['', 'None — built-in race rules']],
        hint: 'Optional installed rule plugin. Configure and start it in App Settings → Plugins. Its fuel and tyre multipliers, lap-time consequences and competition-point bonus are frozen before racing. These rules cannot be switched during a race.'
      },
      { key: 'layout', group: 'screens', label: 'Timing Page/Race Screen — Main', type: 'ref', ref: 'layouts', blank: 'Default layout' },
      {
        key: 'layout2',
        group: 'screens',
        label: 'Timing Page/Race Screen — Second Display',
        type: 'ref',
        ref: 'layouts',
        blank: 'Same as main screen'
      },
      { key: 'audioSet', group: 'screens', label: 'Audio Set (announcements)', type: 'ref', ref: 'audiosets', blank: 'No audio' },
      {
        key: 'startPower',
        group: 'trackmate',
        label: 'Track power when a race starts (Trackmate relay)',
        ask: 'The track has power while the start lights count down',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        hint: 'Off: the power comes on when the lights go out.'
      },
      {
        key: 'trackCallSummary',
        group: 'trackmate',
        label: 'Track Call Button',
        type: 'trackcallsummary',
        transient: true,
        hint: 'Set its behaviour in Race Settings. The same setting is used by Trackmate, Parallel Port and the SlotForge boards.'
      }
      // (retired in 1.1.0 with the old SlotForge Nano / Uno sketch: the 'box' group is not in the form; these keys stay so saved setups keep their values)
    ]
  },
  // Fuel rules: tank, a fixed use per lap, refuelling. Chosen per race setup.
  fuelrules: {
    label: 'Fuel system',
    plural: 'Fuel systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'tank', 'perLap', 'rate'],
    card: ['tank', 'perLap', 'rate'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, tank size, fuel used per lap and refuelling speed', open: true },
      { id: 'empty', title: 'Empty tank', note: 'What happens when the fuel runs out', open: true }
    ],
    // The form of a fuel system has a rail, as the forms of the other systems do. The three metric inputs sit together on one row.
    rail: [
      {
        id: 'basics',
        title: 'Tank and pit',
        ask: 'How much fuel is used, and how quickly it goes back in',
        icon: 'fuel',
        open: true,
        live: true,
        cols: 3,
        groups: ['basics']
      },
      { id: 'empty', title: 'Empty tank', ask: 'What happens when the fuel runs out', icon: 'alert', open: true, groups: ['empty'] }
    ],
    used: { entity: 'racesetups', key: 'fuelRules' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this fuel system' },
      {
        key: 'tank',
        group: 'basics',
        label: 'Tank capacity',
        formLabel: 'Tank · What a full tank holds',
        type: 'number',
        suffix: 'litres',
        default: 120,
        icon: 'fuel'
      },
      {
        key: 'perLap',
        group: 'basics',
        label: 'Fuel consumption',
        formLabel: 'Used in a lap · At normal pace',
        type: 'number',
        suffix: 'litres per lap',
        default: 2,
        icon: 'drop'
      },
      {
        key: 'rate',
        group: 'basics',
        label: 'Refuel speed',
        formLabel: 'Refuelling · How fast fuel goes back in at a stop',
        type: 'number',
        suffix: 'litres per second',
        default: 10,
        icon: 'gauge',
        hint: 'From empty, a full tank takes tank capacity divided by this speed. Weather and tyre effects can alter an individual stop.'
      },
      { key: 'fuelMath', group: 'basics', label: 'Fuel maths', type: 'fuelmath', transient: true, full: true },
      {
        key: 'empty',
        group: 'empty',
        label: 'When the fuel runs out',
        ui: 'cards',
        type: 'select',
        default: 'retire',
        icons: { retire: 'ban', stop: 'clock', warn: 'arrow' },
        options: [
          ['retire', 'The car retires from the race'],
          ['stop', 'Laps stop counting until it has refuelled'],
          ['warn', 'The car carries on', 'A penalty system can add points for it.']
        ]
      }
    ]
  },
  // Penalty systems: penalty points unlock consequences. Chosen per race setup.
  penaltysystems: {
    label: 'Penalty system',
    plural: 'Penalty systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'ruleMode', 'dqPoints'],
    card: ['ruleMode', 'dqPoints'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, and what a driver’s growing point total does', open: true },
      { id: 'special', title: 'Special penalties', note: 'Named penalties the Race Director can give straight away', open: true },
      { id: 'limits', title: 'Disqualification and automatic points', note: 'When a driver is out, and points for an empty tank' }
    ],
    // The form of a penalty system has a rail, as the form of a race setup has (1.73.0, renderer/railform.js, words in renderer/systemwords.js): a section for every group, in the colour of the system.
    // See racesetups.rail for what the parts mean; live: the section has a note under its settings that follows what is typed. used: where this system is chosen (the race setups that use it).
    // 2.4.0 (System Sheet): reworded; three sections.
    rail: [
      {
        id: 'basics',
        title: 'Points and what they cost',
        ask: 'What a driver’s growing point total does',
        icon: 'clock',
        open: true,
        live: true,
        groups: ['basics']
      },
      {
        id: 'special',
        title: 'Named penalties',
        ask: 'Buttons the Race Director can give straight away',
        icon: 'racesetups',
        open: true,
        groups: ['special']
      },
      {
        id: 'limits',
        title: 'Disqualification',
        ask: 'When a driver is out, and what an empty tank costs',
        icon: 'ban',
        optional: true,
        groups: ['limits']
      }
    ],
    used: { entity: 'racesetups', key: 'penaltySystem' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this penalty system' },
      {
        key: 'ruleMode',
        group: 'basics',
        label: 'Point consequences',
        ui: 'cards',
        type: 'select',
        default: 'custom',
        icons: { time: 'clock', laps: 'flag', pit: 'pit', custom: 'sliders' },
        options: [
          ['time', 'Add time', 'Set a time total for each point level.'],
          ['laps', 'Deduct scoring laps', 'Set the scoring-lap total lost at each level.'],
          ['pit', 'Force pit stops', 'Set the mandatory stop at each level.'],
          ['custom', 'Custom rules', 'Mix time, scoring laps and mandatory pit stops in one ladder.']
        ]
      },
      {
        key: 'rules',
        group: 'basics',
        label: 'Penalty ladder',
        type: 'penaltyrules',
        full: true,
        hint: 'Each row is the total consequence from that point level onwards. A higher row replaces the earlier total; it does not add it again.'
      },
      { key: 'types', group: 'special', label: 'Special penalties', type: 'penaltytypes', optional: true },
      {
        key: 'dqOn',
        group: 'limits',
        label: 'Disqualify at a point limit',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      },
      {
        key: 'dqPoints',
        group: 'limits',
        label: 'Disqualify at this many points',
        formLabel: 'Point limit · A driver with this many points is out',
        type: 'number',
        min: 1,
        suffix: 'points',
        default: 10,
        showIf: [{ dqOn: ['on'] }]
      },
      {
        key: 'dqUnserved',
        group: 'limits',
        label: 'Disqualify if a mandatory penalty stop is unserved at the finish',
        formLabel: 'Unserved penalty stop · Disqualify a driver who has not served it by the finish',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      },
      {
        key: 'fuelPoints',
        group: 'limits',
        label: 'Penalty points for every lap driven on an empty tank',
        formLabel: 'Empty tank · Points for every lap on an empty tank',
        type: 'number',
        suffix: 'points',
        optional: true,
        hint: 'Only for fuel systems where the car carries on when the fuel runs out. Empty or 0 = no points.'
      }
    ]
  },
  // Damage systems: the levels of damage a car can have, what each level asks of the pit stop, and the incidents the Race Director can give. Chosen per race setup.
  damagesystems: {
    label: 'Damage system',
    plural: 'Damage systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'stop', 'deslotPoints'],
    card: ['stop', 'deslotPoints'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, the stop in the pits and the damage of a deslot', open: true },
      { id: 'levels', title: 'Levels', note: 'How much damage asks for which stop in the pits', open: true },
      { id: 'incidents', title: 'Incidents', note: 'What the Race Director can give a car with a button', open: true },
      { id: 'failures', title: 'Car Failures', note: 'Failures that strike a car at random during a race (off to begin with)' },
      { id: 'fines', title: 'Penalty points', note: 'For a stop that is late, and for leaving too early' }
    ],
    // The form of a damage system has a rail (1.73.0), as the form of a penalty system does; see there.
    // 2.4.0 (System Sheet): the penalty points for a late or early stop sit with the levels whose deadlines they follow.
    rail: [
      {
        id: 'basics',
        title: 'The repair stop',
        ask: 'How the repair works, and what a deslot costs',
        icon: 'garage',
        open: true,
        groups: ['basics']
      },
      {
        id: 'levels',
        title: 'Damage levels',
        ask: 'Which damage asks for which stop, and what a late or early stop costs',
        icon: 'stairs',
        open: true,
        groups: ['levels', 'fines']
      },
      { id: 'incidents', title: 'Incidents', ask: 'The buttons the Race Director gets', icon: 'bolt', open: true, groups: ['incidents'] },
      {
        id: 'failures',
        title: 'Car failures',
        ask: 'Failures that strike a car at random',
        icon: 'cog',
        optional: true,
        groups: ['failures']
      }
    ],
    used: { entity: 'racesetups', key: 'damageSystem' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this damage system' },
      {
        key: 'stop',
        group: 'basics',
        label: 'Repair and the other work in the stop',
        ui: 'cards',
        type: 'select',
        default: 'overlap',
        icons: { overlap: 'parallel', add: 'arrow' },
        options: [
          ['overlap', 'At the same time', 'The longest job counts: a repair of 15 seconds and refuelling for 8 seconds is 15 seconds.'],
          ['add', 'One after the other', 'The repair starts when the other work in the stop is done.']
        ],
        hint: 'Repairs can overlap refuelling or follow it. Tyre changes have their own duration and order in Tyre Wear.'
      },
      {
        key: 'deslotPoints',
        group: 'basics',
        label: 'Damage points for a deslot',
        formLabel: 'Deslot · Damage points a deslot gives',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        hint: 'A lap slower than the deslot time of the track (Tracks > Lap time limits) gives this many damage points. 0 = none.'
      },
      { key: 'levels', group: 'levels', label: 'Levels', type: 'damagelevels', optional: true },
      { key: 'incidents', group: 'incidents', label: 'Incidents', type: 'damageincidents', optional: true },
      {
        key: 'failuresOn',
        group: 'failures',
        label: 'Car Failures',
        ask: 'Cars get failures at random during a race',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On: cars get failures at random during a race']
        ],
        hint: 'A failure (a slow puncture, brakes that do not work, an engine that gives up) strikes a car at a random moment, without a hit. It asks a stop in the pits, like a level of damage, and adds no damage points. Cars are rolled when the race starts, every heat again.'
      },
      { key: 'failures', group: 'failures', label: 'The failures', type: 'carfailures', optional: true, showIf: [{ failuresOn: ['on'] }] },
      {
        key: 'failFrom',
        group: 'failures',
        label: 'Earliest moment of a failure (% of the race)',
        type: 'number',
        min: 0,
        max: 100,
        default: 10,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'A failure never comes before this part of the race (of its laps, or of its time).'
      },
      {
        key: 'failTo',
        group: 'failures',
        label: 'Latest moment of a failure (% of the race)',
        type: 'number',
        min: 0,
        max: 100,
        default: 90,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'A failure never comes after this part of the race. A failure never comes in the first lap or the last one.'
      },
      {
        key: 'failMax',
        group: 'failures',
        label: 'Failures for a car in a race, at most',
        formLabel: 'At most · Failures for one car in a race',
        type: 'number',
        min: 1,
        default: 1,
        showIf: [{ failuresOn: ['on'] }],
        hint: 'When more failures come up for a car than this, a few are kept at random. A car has one failure at a time: the next comes after the stop that cleared the first.'
      },
      {
        key: 'latePoints',
        group: 'fines',
        label: 'Penalty points for every lap after the deadline of a level',
        formLabel: 'Late stop · Points for every lap after the deadline of a level',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        hint: 'A level can say the car must be in the pits within some laps. It needs a penalty system in the race setup; without one the late lap is only called out. 0 = none.'
      },
      {
        key: 'earlyPoints',
        group: 'fines',
        label: 'Penalty points for leaving before the repair is done',
        formLabel: 'Leaving early · Points for leaving before the repair is done',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: 1,
        hint: 'The damage stays. It needs a penalty system in the race setup. 0 = none.'
      }
    ]
  },
  // Tyre wear systems (1.40.0): tyres lose life from 100% to 0% while a car drives, a pit stop gives a fresh set, and the life helps or hinders the car. Chosen per race setup.
  tyrewearsystems: {
    label: 'Tyre wear system',
    plural: 'Tyre wear systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'unit', 'zero', 'changeSeconds'],
    card: ['unit', 'zero', 'changeSeconds'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      {
        id: 'basics',
        title: 'Counting',
        note: 'Per lap or per distance, and where wear counts',
        open: true
      },
      { id: 'tyres', title: 'Tyres', note: 'How long a fresh set lasts at normal pace', open: true },
      {
        id: 'temperature',
        title: 'Temperature & Warm-Up',
        note: 'Optional simulated temperature, working ranges and extra wear',
        open: false
      },
      {
        id: 'effect',
        title: 'What worn tyres do',
        note: 'Helping and hindering the car through the fuel rules, and what happens at 0%',
        open: true
      },
      { id: 'pit', title: 'Tyre change', note: 'How long changing tyres takes' },
      {
        id: 'weather',
        title: 'Wear in the weather',
        note: 'How much faster or slower a tyre wears in dry, cloudy, wet and clearing weather (only used in a race with a Weather System)'
      },
      {
        id: 'mand',
        title: 'Mandatory stops',
        note: 'Stops for tyres, and two different dry tyres, that every car must have made by the finish'
      },
      {
        id: 'sets',
        title: 'Sets',
        note: 'How many sets of every tyre a car or a team has, and what the Race Director can queue for the next stop'
      },
      {
        id: 'warn',
        title: 'Warnings',
        note: 'Where the life of the tyres turns amber and red on the widgets, and when the audio set speaks'
      }
    ],
    // The form of a tyre wear system has a rail (1.75.0), as the forms of the other systems do; see penaltysystems.rail.
    // cols: 3 puts three settings on a row (the three switches of What worn tyres do, the two places of Basics).
    // 2.4.0 (System Sheet): six sections on one page, regrouped: Wear holds Basics and The tyres; Pit stops and sets holds the pit stop, the sets and the mandatory stops.
    rail: [
      {
        id: 'basics',
        title: 'Wear',
        ask: 'How wear is counted, where, and how long each tyre lasts',
        icon: 'tyre',
        open: true,
        live: true,
        cols: 3,
        groups: ['basics', 'tyres']
      },
      {
        id: 'effect',
        title: 'Worn tyres',
        ask: 'Do they change the car, and what happens at 0%?',
        icon: 'gauge',
        open: true,
        cols: 3,
        groups: ['effect']
      },
      {
        id: 'pit',
        title: 'Pit stops and sets',
        ask: 'The tyre change, the sets each car has, and the stops it must make',
        icon: 'garage',
        groups: ['pit', 'sets', 'mand']
      },
      {
        id: 'warn',
        title: 'Warnings',
        ask: 'When the widgets change colour, and when the audio set speaks',
        icon: 'bell',
        live: true,
        groups: ['warn']
      },
      {
        id: 'temperature',
        title: 'Temperature',
        ask: 'How tyres warm up and cool down',
        icon: 'tyre',
        optional: true,
        live: true,
        groups: ['temperature']
      },
      {
        id: 'weather',
        title: 'Weather',
        ask: 'How much faster or slower a tyre wears in each kind of weather',
        icon: 'weather',
        optional: true,
        groups: ['weather']
      }
    ],
    used: { entity: 'racesetups', key: 'tyreWear' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this tyre wear system' },
      {
        key: 'unit',
        group: 'basics',
        label: 'Wear is counted per',
        ui: 'seg',
        full: true,
        type: 'select',
        default: Tw.DEFAULTS.unit,
        options: [
          ['lap', 'Lap'],
          ['distance', 'Distance']
        ],
        hint: 'Distance counts the wear per 100 m, or per 100 ft when the distance unit of the app is feet. It uses the lane length of the track, so a longer lane wears the tyres more per lap. Choose it for Distance Racing: the numbers below are then per 100 m (100 ft), and the widgets say how many metres (feet) of tyre are left. A lane without a length counts every lap as the distance.'
      },
      {
        key: 'practice',
        group: 'basics',
        label: 'Tyres also wear in practice',
        ask: 'Tyres also wear in practice',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.practice,
        options: [
          ['off', 'No tyre wear'],
          ['on', 'Tyre wear']
        ]
      },
      { key: 'tyres', group: 'tyres', label: 'Tyres', type: 'tyretable' },
      {
        key: 'tempOn',
        group: 'temperature',
        label: 'Simulate tyre temperature',
        ask: 'Simulate tyre temperature',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ],
        hint: 'Optional gameplay model. Cold and hot tyres add wear once, alongside weather effects. Measured lap times and hardware outputs are unchanged.'
      },
      {
        key: 'temperature',
        group: 'temperature',
        label: 'Compound temperatures',
        type: 'tyretemperature',
        full: true,
        showIf: [{ tempOn: ['on'] }]
      },
      {
        key: 'effect',
        group: 'effect',
        label: 'Hinder or help the car through the fuel rules',
        ask: 'Hinder or help the car through the fuel rules',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Tw.DEFAULTS.effect,
        options: [
          ['on', 'Yes (needs a Fuel system)'],
          ['off', 'No']
        ],
        hint: 'Needs a Fuel system in the race setup. The grip curve of every tyre (in The tyres) decides how much. A hindered car uses more fuel a lap and refuels slower, and together with the weather the percentages are added (never more than 90%). Lap times and records are never changed.'
      },
      {
        key: 'eUse',
        group: 'effect',
        label: 'The fuel used in a lap',
        ask: 'The fuel used in a lap',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eUse,
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ effect: ['on'] }]
      },
      {
        key: 'eRate',
        group: 'effect',
        label: 'The refuelling speed',
        ask: 'The refuelling speed',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eRate,
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ effect: ['on'] }]
      },
      {
        key: 'eTank',
        group: 'effect',
        label: 'The size of the tank',
        ask: 'The size of the tank',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: Tw.DEFAULTS.eTank,
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        showIf: [{ effect: ['on'] }]
      },
      {
        key: 'zero',
        group: 'effect',
        label: 'When the tyres reach 0%',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.zero,
        options: [
          ['none', 'Nothing, only show it', 'The tyres are shown as worn out and the car races on.'],
          ['points', 'Penalty points every lap', 'Every lap on worn out tyres adds penalty points.'],
          ['lap', 'The lap does not count', 'Laps are not counted until the car has been in the pits for new tyres.'],
          ['retire', 'The car retires', 'The car is out of the race.']
        ],
        hint: 'Works without Fuel too. It applies from the lap after the one that wore the tyres out, until the car has been in the pits for new tyres. Nothing: the car races on. The lap does not count: the car drives on, but its laps are not counted until it has been in the pits for new tyres.'
      },
      {
        key: 'zeroPoints',
        group: 'effect',
        label: 'Penalty points every lap',
        formLabel: 'Penalty points · Every lap on a tyre at 0%',
        type: 'number',
        suffix: 'points',
        min: 0,
        default: Tw.DEFAULTS.zeroPoints,
        showIf: [{ zero: ['points'] }],
        hint: 'Needs a penalty system in the race setup. Without one nothing is added.'
      },
      {
        key: 'changeSeconds',
        group: 'pit',
        label: 'Changing tyres takes',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        default: Tw.DEFAULTS.changeSeconds,
        hint: '0 means no time: the new set is on when the pit stop starts. A car must stand on the sensor in the pits that long; one that leaves earlier keeps its worn tyres (and it is logged). The seconds count from the moment the car stopped on the sensor.'
      },
      {
        key: 'stop',
        group: 'pit',
        label: 'Together with the other work in the stop (refuelling, repair)',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.stop,
        icons: { overlap: 'parallel', add: 'arrow' },
        options: [
          ['overlap', 'At the same time', 'The longest job counts.'],
          ['add', 'One after the other', 'The times of the jobs add up.']
        ]
      },
      { key: 'mult', group: 'weather', label: 'Wear in the weather', type: 'wxmult' },
      {
        key: 'mandStops',
        group: 'mand',
        label: 'Stops for tyres every car must make (0 = none)',
        formLabel: 'Tyre stops · Every car must make (0 is none)',
        type: 'number',
        suffix: 'stops',
        min: 0,
        max: 20,
        default: Tw.DEFAULTS.mandStops,
        hint: 'A stop counts when tyres were fitted in it (a car that leaves before the tyre change is done, or finds no set left, has not made one). Judged when a car finishes, or when the race ends; a race that is stopped by the Race Director is not judged. A car that retires or is disqualified is not judged. Every heat of a heat race is judged on its own. Only in a race and in heats, never in a practice.'
      },
      {
        key: 'mandTwo',
        group: 'mand',
        label: 'Two different dry tyres must be used',
        ask: 'Two different dry tyres must be used',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: Tw.DEFAULTS.mandTwo,
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        hint: 'As in Formula 1: a car must have driven laps on at least two different dry tyres (Hard, Medium, Soft, Supersoft). A car that raced on Intermediate or Wet tyres has kept the rule, as in a wet race.'
      },
      {
        key: 'mandPenalty',
        group: 'mand',
        label: 'A car that did not keep the rule gets',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.mandPenalty,
        options: [
          ['none', 'Only noted', 'It shows in the results, nothing else happens.'],
          ['time', 'Seconds added', 'Added to the race time of the car, whatever the penalty system says.'],
          ['points', 'Penalty points', 'Needs a penalty system in the race setup.'],
          ['dq', 'Disqualified', 'The car is put last, out of the race.']
        ],
        hint: 'Only used when a rule above is set. Without a penalty system, penalty points give nothing (and the result says so).'
      },
      {
        key: 'mandSeconds',
        group: 'mand',
        label: 'Seconds added to the race time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        max: 3600,
        default: Tw.DEFAULTS.mandSeconds,
        showIf: [{ mandPenalty: ['time'] }]
      },
      {
        key: 'mandPoints',
        group: 'mand',
        label: 'Penalty points',
        type: 'number',
        suffix: 'points',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.mandPoints,
        showIf: [{ mandPenalty: ['points'] }]
      },
      {
        key: 'setsMode',
        group: 'sets',
        label: 'The sets belong to',
        ui: 'cards',
        type: 'select',
        default: Tw.DEFAULTS.setsMode,
        options: [
          ['none', 'No limit', 'Every stop gives a fresh set of the same tyre.'],
          ['car', 'Each car has its own', 'A car has its own box of sets.'],
          ['team', 'The team shares them', 'All the cars of a team take their sets from one box (a car with no team has a box of its own).']
        ],
        hint: 'With no limit the Race Director can still queue another tyre for the next stop.'
      },
      {
        key: 'sets',
        group: 'sets',
        label: 'Sets of every tyre',
        type: 'tyresets',
        showIf: [{ setsMode: ['car', 'team'] }],
        hint: 'The set a car starts on counts as one. 0 means that tyre is not allowed in this race. A set that was taken off is not used again, and a tyre with no sets left can not be fitted or queued: the car then gets its own tyre, or a dry tyre that is left (and keeps its worn tyres when there is nothing left to fit). In a race with weather the rain brings Intermediate or Wet tyres at the next stop, from their sets, before a tyre the Race Director queued.'
      },
      {
        key: 'warn',
        group: 'warn',
        label: 'Amber · life left when the widgets turn amber',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.warn
      },
      {
        key: 'crit',
        group: 'warn',
        label: 'Red · life left when the widgets turn red',
        type: 'number',
        suffix: '%',
        min: 0,
        max: 100,
        default: Tw.DEFAULTS.crit
      },
      {
        key: 'call1',
        group: 'warn',
        label: 'First audio call · at this much life left',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call1,
        hint: 'The audio set says "tyres at 50 percent" when the tyres have this much life left or less (the call "A car\'s tyres reach a wear level" in the group Tyre wear). Each of the three levels is said once for every set of tyres. Empty = no call at this level.'
      },
      {
        key: 'call2',
        group: 'warn',
        label: 'Second audio call',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call2
      },
      {
        key: 'call3',
        group: 'warn',
        label: 'Third audio call',
        type: 'number',
        suffix: '%',
        min: 1,
        max: 99,
        default: Tw.DEFAULTS.call3
      }
    ]
  },
  // Weather systems: a spell of rain with a forecast, the tyres to change in the pits, and what the wrong tyres cost. Chosen per race setup.
  weathersystems: {
    label: 'Weather system',
    plural: 'Weather systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'unit', 'startMode', 'rainMode'],
    card: ['unit', 'startMode', 'rainMode'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Counting', note: 'In laps of the leader or in minutes of racing', open: true },
      {
        id: 'forecast',
        title: 'When and how long',
        note: 'When it starts and how long it lasts, with the clouds before and the drying after',
        open: true
      },
      { id: 'tyres', title: 'Tyres and penalties', note: 'Which tyres a pit stop gives, and the points for staying on the wrong tyres' },
      {
        id: 'hinder',
        title: 'Hindering the cars',
        note: 'The fuel-strategy cost of the wrong tyres: fuel use, refuelling and tank size',
        open: true
      },
      {
        id: 'conditions',
        title: 'Track conditions',
        note: 'Track and air temperature, wind speed and direction for every weather state (shown by the Track Conditions widget, said by the audio)'
      }
    ],
    // The form of a weather system has a rail (1.74.0), as the forms of the Penalty and Damage systems do; see penaltysystems.rail. cols: 3 puts three settings on a row (the three switches of Hindering the cars).
    // 2.4.0 (System Sheet): how the weather is counted is part of The rain.
    rail: [
      {
        id: 'forecast',
        title: 'The rain',
        ask: 'How the weather is counted, when the rain starts and how long it lasts',
        icon: 'weather',
        open: true,
        groups: ['basics', 'forecast']
      },
      { id: 'tyres', title: 'Tyres', ask: 'What a pit stop gives, and what the wrong tyres cost', icon: 'tyre', groups: ['tyres'] },
      {
        id: 'hinder',
        title: 'Hindering the cars',
        ask: 'What the wrong tyres cost in fuel',
        icon: 'wind',
        optional: true,
        open: true,
        cols: 3,
        groups: ['hinder']
      },
      {
        id: 'conditions',
        title: 'Track conditions',
        ask: 'How warm and how windy it is in each kind of weather',
        icon: 'thermo',
        optional: true,
        groups: ['conditions']
      }
    ],
    used: { entity: 'racesetups', key: 'weather' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this weather system' },
      {
        key: 'unit',
        group: 'basics',
        label: 'Counted in',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps of the leader'],
          ['time', 'Minutes of racing']
        ],
        hint: 'Laps: the weather changes when the leading car has driven that many laps. Minutes: it changes at that time in the race (a paused race does not count). Every number below that says laps or minutes follows this choice.'
      },
      { key: 'wxLine', group: 'forecast', label: 'The weather of this race', type: 'wxtimeline', hint: 'It follows the numbers you type' }, // (the bar: drawn by the form, not a setting)
      {
        key: 'startMode',
        group: 'forecast',
        label: 'The rain starts',
        ui: 'cards',
        type: 'select',
        default: 'point',
        icons: { point: 'clock', random: 'dice', director: 'racesetups' },
        options: [
          ['point', 'At a set moment', 'You choose the moment. It is the same every race.'],
          ['random', 'At a random moment', 'Somewhere between two limits you choose.'],
          ['director', 'Only when the Race Director says so', 'Nobody knows when it comes.']
        ],
        hint: 'A set or random moment: the forecast decides, and the Race Director only watches. Only when the Race Director says so: nothing happens by itself, he sets Dry, Cloudy, Wet or Clearing with the buttons on the Director page.'
      },
      {
        key: 'startAt',
        group: 'forecast',
        label: 'The rain starts after',
        ui: 'sentence',
        sentence: ['The rain starts after', '{unit}', '', ''],
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startAt,
        showIf: [{ startMode: ['point'] }],
        hint: 'Rain after 8 laps means after the leading car has completed 8 laps. 0 is rain from the start.'
      },
      {
        key: 'startFrom',
        group: 'forecast',
        label: 'The rain starts at the earliest after',
        ui: 'sentence',
        sentence: ['The rain starts at the earliest after', '{unit}', 'and at the latest after', '{unit}'],
        with: 'startTo',
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startFrom,
        showIf: [{ startMode: ['random'] }]
      },
      {
        key: 'startTo',
        group: 'forecast',
        label: 'The rain starts at the latest after',
        ui: 'with',
        type: 'number',
        min: 0,
        default: Wx.DEFAULTS.startTo,
        showIf: [{ startMode: ['random'] }]
      },
      {
        key: 'rainMode',
        group: 'forecast',
        label: 'The rain lasts',
        ui: 'seg',
        type: 'select',
        default: 'fixed',
        options: [
          ['fixed', 'A set time'],
          ['random', 'A random time (between two limits)']
        ],
        showIf: [{ startMode: ['point', 'random'] }]
      },
      {
        key: 'rainFor',
        group: 'forecast',
        label: 'The rain lasts',
        ui: 'sentence',
        sentence: ['The rain lasts', '{unit}', '', ''],
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainFor,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['fixed'] }]
      },
      {
        key: 'rainMin',
        group: 'forecast',
        label: 'The rain lasts at least',
        ui: 'sentence',
        sentence: ['The rain lasts at least', '{unit}', 'and at most', '{unit}'],
        with: 'rainMax',
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainMin,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['random'] }]
      },
      {
        key: 'rainMax',
        group: 'forecast',
        label: 'The rain lasts at most',
        ui: 'with',
        type: 'number',
        min: 1,
        default: Wx.DEFAULTS.rainMax,
        showIf: [{ startMode: ['point', 'random'], rainMode: ['random'] }]
      },
      {
        key: 'cloudyFor',
        group: 'forecast',
        label: 'Cloudy before the rain (0 = none)',
        formLabel: 'Cloudy before the rain · 0 is none',
        type: 'number',
        min: 0,
        suffix: '{unit}',
        default: Wx.DEFAULTS.cloudyFor,
        showIf: [{ startMode: ['point', 'random'] }],
        hint: 'The warning: the sky clouds over before the rain starts. A pit stop in Cloudy puts Wet (or Intermediate) tyres on the car. If the rain starts sooner than this, it is cloudy from the start.'
      },
      {
        key: 'clearingFor',
        group: 'forecast',
        label: 'Clearing after the rain (0 = none)',
        formLabel: 'Clearing after the rain · 0 is none',
        type: 'number',
        min: 0,
        suffix: '{unit}',
        default: Wx.DEFAULTS.clearingFor,
        showIf: [{ startMode: ['point', 'random'] }],
        hint: 'The rain has stopped and the track is drying. A pit stop in Clearing puts the dry tyres back (or Intermediate). Cars do not have to change yet.'
      },
      {
        key: 'sameInHeats',
        group: 'forecast',
        label: 'In every heat',
        ui: 'seg',
        type: 'select',
        default: 'same',
        options: [
          ['same', 'The same weather in every heat'],
          ['new', 'New random weather in every heat']
        ],
        showIf: [{ startMode: ['random'] }, { startMode: ['point'], rainMode: ['random'] }],
        hint: 'Only used when something is random. The same weather keeps the heats fair.'
      },
      {
        key: 'cloudyTyre',
        group: 'tyres',
        label: 'A pit stop in Cloudy gives',
        ui: 'seg',
        type: 'select',
        default: 'wet',
        options: [
          ['wet', 'Wet tyres'],
          ['inter', 'Intermediate tyres']
        ]
      },
      {
        key: 'clearingTyre',
        group: 'tyres',
        label: 'A pit stop in Clearing gives',
        ui: 'seg',
        type: 'select',
        default: 'dry',
        options: [
          ['dry', 'The tyres of the car (dry)'],
          ['inter', 'Intermediate tyres']
        ]
      },
      {
        key: 'react',
        group: 'tyres',
        label: 'Laps to change tyres when the weather asks for it',
        formLabel: 'Time to change tyres · Laps a car has when the weather asks for it',
        full: true,
        type: 'number',
        min: 0,
        suffix: 'laps',
        default: Wx.DEFAULTS.react,
        hint: 'When it rains a car on dry tyres has to come into the pits within this many laps; when it is dry again a car on Wet or Intermediate tyres has to. A car that does not is given the points below. Cloudy and Clearing ask for nothing.'
      },
      {
        key: 'wetPoints',
        group: 'tyres',
        label: 'Penalty points for not switching to Wet tyres',
        formLabel: 'Not on Wet tyres · Penalty points',
        type: 'number',
        min: 0,
        suffix: 'points',
        default: Wx.DEFAULTS.wetPoints,
        hint: 'Needs a penalty system in the race setup. Without one the car is only called out and hindered. 0 = no points.'
      },
      {
        key: 'dryPoints',
        group: 'tyres',
        label: 'Penalty points for not switching back to dry tyres',
        formLabel: 'Not back on dry tyres · Penalty points',
        type: 'number',
        min: 0,
        suffix: 'points',
        default: Wx.DEFAULTS.dryPoints
      },
      {
        key: 'repeat',
        group: 'tyres',
        label: 'The points are given',
        full: true,
        ui: 'seg',
        type: 'select',
        default: 'once',
        options: [
          ['once', 'Once'],
          ['every', 'For every lap until the car has changed tyres']
        ]
      },
      {
        key: 'hinder',
        group: 'hinder',
        label: 'Apply a wrong-tyre fuel handicap',
        ask: 'Apply a wrong-tyre fuel handicap',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes: they use more fuel and refuel slower (needs a Fuel system)'],
          ['off', 'No']
        ],
        hint: 'This changes fuel strategy, not measured lap times: cars can use more fuel, refuel slower and have a smaller tank. Percentages are added per enabled effect (never more than 90%). It stops when the car has the right tyres. Cars that are hindered are shown on the Director page.'
      },
      {
        key: 'hUse',
        group: 'hinder',
        label: 'Hinder the fuel use',
        ask: 'Hinder the fuel use',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      {
        key: 'hRate',
        group: 'hinder',
        label: 'Hinder the refuelling speed',
        ask: 'Hinder the refuelling speed',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'on',
        options: [
          ['on', 'Yes'],
          ['off', 'No']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      {
        key: 'hTank',
        group: 'hinder',
        label: 'Make the tank smaller',
        ask: 'Make the tank smaller',
        ui: 'switch',
        on: 'on',
        third: true,
        type: 'select',
        default: 'off',
        options: [
          ['off', 'No'],
          ['on', 'Yes']
        ],
        showIf: [{ hinder: ['on'] }]
      },
      { key: 'wxHinder', group: 'hinder', label: 'Wrong-tyre fuel handicap map', type: 'wxhinder', showIf: [{ hinder: ['on'] }] }, // (the table of the 12 numbers: drawn by the form, the numbers are the settings below)
      ...WX_TABLE,
      WX_COND[0],
      { key: 'wxCond', group: 'conditions', label: 'The conditions in every kind of weather', type: 'wxcond' }, // (the table of the 16 numbers: drawn by the form)
      ...WX_COND.slice(1)
    ]
  },
  // Timing page layouts, built in the layout editor (Customization > Layout Editor).
  layouts: { label: 'Layout', plural: 'Layouts', title: ['name'], internal: true, fields: [] },
  raceclasses: {
    label: 'Class',
    plural: 'Classes',
    title: ['name'],
    linked: false,
    list: ['name', 'yearFrom', 'yearTo', 'rearAxleMax'],
    fields: [
      { key: 'name', label: 'Class name', type: 'text' },
      ...Rally.CLASS_FIELDS,
      { key: 'color', label: 'Class colour', type: 'color', default: '#63b9db' },
      {
        key: 'icon',
        label: 'Class icon',
        type: 'select',
        default: 'car',
        options: [
          ['car', 'Car'],
          ['driver', 'Driver'],
          ['layers', 'Team'],
          ['none', 'No icon'],
          ['racesetups', 'Flag']
        ]
      }
    ]
  },
  rulebooks: Rally.rulebooks,
  // (one record with the event in rally_events: sqlite-rally.ts)
  events: Rally.events,
  multiclasssystems: { label: 'Multi-Class System', plural: 'Multi-Class Systems', title: ['name'], internal: true, fields: [] },
  virtualrivalsystems: { label: 'Virtual Rival System', plural: 'Virtual Rival Systems', title: ['name'], internal: true, fields: [] },
  // Picture sets for the Fuel and Race flag widgets, made in Customization > Image Settings and chosen in the widget.
  audiosets: { label: 'Audio set', plural: 'Audio sets', title: ['name'], internal: true, fields: [] },
  customwidgets: { label: 'Custom widget', plural: 'Custom widgets', title: ['name'], internal: true, fields: [] },
  imagesets: { label: 'Image set', plural: 'Image sets', title: ['name'], internal: true, fields: [] },
  // Rotation setups (1.6.0): a heat plan made by hand, in Race Setup > Rotation Setups, and chosen in a race setup (see rotation.js).
  rotationsetups: { label: 'Rotation setup', plural: 'Rotation setups', title: ['name'], internal: true, fields: [] },
  // Championships (1.55.0): rounds with their sessions, and a roster of drivers, made in Race Setup > Championships (see championship.js). A session that counts for one carries the tag of it (session.champ).
  championships: { label: 'Championship', plural: 'Championships', title: ['name'], internal: true, fields: [] },
  // Leaderboard row designs, built in Customization > Leaderboard Editor.
  chartdesigns: { label: 'Chart design', plural: 'Chart designs', title: ['name'], internal: true, fields: [] },
  rowdesigns: { label: 'Row design', plural: 'Row designs', title: ['name'], internal: true, fields: [] },
  // (2026-12) one logo per car make (a slotcar's Car make, its manufacturer field): set in the car's form, shown by the Car Make Logo widget and in the Garage (renderer/carmakers.ts).
  // { name, logo }: the make is found by its name, whatever its capitals or spaces.
  carmakers: {
    label: 'Car make logo',
    plural: 'Car make logos',
    title: ['name'],
    internal: true,
    fields: [
      { key: 'name', label: 'Car make', type: 'text' },
      { key: 'logo', label: 'Logo', type: 'image', optional: true }
    ]
  },
  // Saved by the app itself while racing; never edited through forms.
  sessions: { label: 'Session', plural: 'Sessions', title: ['setupName'], internal: true, fields: [] },
  laps: { label: 'Lap', plural: 'Laps', title: ['lapNumber'], internal: true, fields: [] }
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
