// One definition per kind of item. To add a field, add one line to its `fields` list;
// forms, lists and the database file pick it up automatically (old data stays valid).
// A field with unit: 'm' or 'mm' holds a length (kept in metres or millimetres). When the distance unit is feet and miles (1.27.0) it is typed in feet or inches; labelFt and hintFt are its words then.
// type: text | longtext | number | date | choice | country | image | tracklength (metres, with a calculator) | gallery (extra pictures)
const Rally = require('./rally-schema'); // the rally fields and the kinds of record that are new in SlotForge Rally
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
        ask: 'What is fitted in this car.',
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
        hint: 'Label this car, for example GT3 or Prototype. Choose a class or create one here. The class rules look at it, and results are kept per class.'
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
        showIf: [{ driverType: ['virtual'] }],
        hint: 'A virtual rival of an earlier version. It does not start in a rally. Choose Human to let it take part.'
      },
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class',
        type: 'ref',
        ref: 'raceclasses',
        optional: true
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
  // Picture sets for the Fuel and Race flag widgets, made in Customization > Image Settings and chosen in the widget.
  audiosets: { label: 'Audio set', plural: 'Audio sets', title: ['name'], internal: true, fields: [] },
  customwidgets: { label: 'Custom widget', plural: 'Custom widgets', title: ['name'], internal: true, fields: [] },
  imagesets: { label: 'Image set', plural: 'Image sets', title: ['name'], internal: true, fields: [] },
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
