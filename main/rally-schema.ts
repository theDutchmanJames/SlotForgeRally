'use strict';
// The rally part of schema.ts: the fields of a stage, a class, a driver and a car that the rally needs, and the kinds of record that are new (rulebooks,
// events). The fields of a rulebook are made from the engine's own list (RallyRulebook.SCHEMA), so a rule that is added there is in the form at once.
const Rules: {
  SCHEMA: SF.RallyRuleField[];
  GROUPS: { id: string; label: string }[];
  DEFAULT: unknown;
  get(o: unknown, path: string): unknown;
} = require('../renderer/rally/rulebook.js');
const YES = [
  ['', 'No'],
  ['yes', 'Yes']
];
const yes = (key: string, group: string, label: string, hint: string) => ({ key, group, label, type: 'select', ui: 'switch', on: 'yes', default: '', options: YES, hint }); // prettier-ignore

// ---- a stage (the entity is still called tracks inside: history, references and the lap race use that name) ----
const STAGE_GROUPS = [
  { id: 'run', title: 'The run', note: 'The kind of stage, its laps, and how a run starts and ends', open: true },
  { id: 'sensors', title: 'Sensors and outputs', note: 'The sensors the stage needs, and what the board switches', open: true },
  { id: 'rules', title: 'Rules of this stage', note: 'What differs from the rulebook on this stage only' }
];
const STAGE_RAIL = [
  {
    id: 'run',
    title: 'The run',
    open: true,
    ask: 'What a car drives here, and how the run starts and ends.',
    icon: 'flag',
    groups: ['run']
  },
  { id: 'sensors', title: 'Sensors and outputs', open: true, ask: 'Which sensors this stage needs, and what is switched for it.', icon: 'timing', groups: ['sensors'] }, // prettier-ignore
  { id: 'rules', title: 'Rules of this stage', open: true, ask: 'Only what differs from the rulebook.', icon: 'rules', groups: ['rules'] }
];
const LOOPS = ['lapLoop', 'crossover', '']; // ('': a stage from before the type existed is a lap loop)
const STAGE_FIELDS = [
  { key: 'code', group: 'run', label: 'Code', type: 'text', optional: true, hint: 'Two or three letters for the coloured badge when there is no picture.' }, // prettier-ignore
  { key: 'type', group: 'run', label: 'Kind of stage', type: 'select', ui: 'cards', full: true, default: 'lapLoop', options: [['lapLoop', 'Lap loop', 'A closed loop: a run is a number of laps.'], ['pointToPoint', 'Point-to-point', 'From a start beam to a finish beam.'], ['crossover', 'Two lanes with a crossover', 'The car changes lanes: a double lap is both lanes.'], ['longLoop', 'Long loop', 'One long lap, on one lap line or from start to finish.']] }, // prettier-ignore
  { key: 'laps', group: 'run', label: 'Laps in a run', type: 'number', min: 1, max: 999, step: 1, default: 3, showIf: LOOPS.map(type => ({ type: [type] })), hint: 'On a crossover stage these are double laps: both lanes once.' }, // prettier-ignore
  { key: 'crossoverMode', group: 'run', label: 'How the two lanes are used', type: 'select', ui: 'seg', default: 'double', options: [['double', 'One car, both lanes'], ['parallel', 'Two cars, a lane each']], showIf: [{ type: ['crossover'] }] }, // prettier-ignore
  { key: 'crossoverStartLane', group: 'run', label: 'The car starts on', type: 'select', ui: 'seg', default: '1', options: [['1', 'Lane 1'], ['2', 'Lane 2']], showIf: [{ type: ['crossover'], crossoverMode: ['double', ''] }] }, // prettier-ignore
  { key: 'startFinish', group: 'run', label: 'It has a start and a finish beam', type: 'select', ui: 'switch', on: 'yes', default: '', options: YES, showIf: [{ type: ['longLoop'] }], hint: 'Off: one lap line starts and ends the run.' }, // prettier-ignore
  { key: 'finishBy', group: 'run', label: 'How a run ends', type: 'select', ui: 'seg', default: 'beam', options: [['beam', 'At the line'], ['hand', 'Stopped by hand']], hint: 'By hand: the desk stops the clock, as on a stage without a finish sensor. That is not marked as a manual time.' }, // prettier-ignore
  { key: 'splits', group: 'sensors', label: 'Split beams', type: 'number', min: 0, max: 9, step: 1, default: 0, showIf: [{ type: ['lapLoop'] }, { type: ['pointToPoint'] }, { type: ['longLoop'] }, { type: [''] }], hint: 'Extra beams between the start and the finish, or inside a lap.' }, // prettier-ignore
  { key: 'splitNames', group: 'sensors', label: 'Names of the splits', type: 'rallysplits', optional: true, showIf: [{ type: ['lapLoop'] }, { type: ['pointToPoint'] }, { type: ['longLoop'] }, { type: [''] }] }, // prettier-ignore
  { key: 'roles', group: 'sensors', label: 'Sensors this stage needs', type: 'rallyroles', transient: true, hint: 'Each of them gets a pin, a lane or a key under App Settings, Timing hardware.' }, // prettier-ignore
  yes('lights', 'sensors', 'Start lights on the board', 'Off: the lights are shown on the screen.'),
  yes('powerRelay', 'sensors', 'The board switches the track power', 'It cuts the power at the finish and at max time.'),
  yes('marshalButton', 'sensors', 'Marshal button', 'A button beside the stage that stops the car.'),
  { key: 'overrides', group: 'rules', label: 'Rules of this stage', type: 'rallyrules', scope: 'stage', default: {}, hint: 'For example its own max time, a flying start, or no practice.' } // prettier-ignore
];

// ---- a class, a driver, a car ----
const CLASS_FIELDS = [
  { key: 'badge', label: 'Letters on the badge', type: 'text', optional: true, maxLength: 3, hint: 'One to three, in place of the dot. Not used when the badge has a picture.' }, // prettier-ignore
  { key: 'badgePicture', label: 'Picture on the badge', type: 'image', optional: true },
  { key: 'yearFrom', label: 'First rallied in or after', type: 'number', min: 1900, max: 2100, step: 1, optional: true, hint: 'The year the real car first rallied. Empty: no lower limit.' }, // prettier-ignore
  { key: 'yearTo', label: 'First rallied in or before', type: 'number', min: 1900, max: 2100, step: 1, optional: true },
  { key: 'rearAxleMax', label: 'Widest rear axle (mm)', type: 'number', min: 0, step: 'any', optional: true, hint: 'Measured over the tyres at scrutineering. Empty: no limit.' }, // prettier-ignore
  {
    key: 'magnets',
    label: 'Magnets',
    type: 'select',
    default: '',
    options: [
      ['', 'Allowed'],
      ['no', 'Not allowed']
    ]
  },
  {
    key: 'motorType',
    label: 'Motor',
    type: 'select',
    default: '',
    options: [
      ['', 'Any'],
      ['inline', 'Inline only'],
      ['angled', 'Inline or angled']
    ]
  },
  {
    key: 'rtrAllowed',
    label: 'Ready-to-run cars',
    type: 'select',
    default: '',
    options: [
      ['', 'Allowed'],
      ['no', 'Not allowed']
    ]
  },
  { key: 'notes', label: 'Notes', type: 'longtext', optional: true }
];
const DRIVER_FIELDS = [
  yes('junior', 'personal', 'Junior', 'For the best junior award. A rulebook can also go by the date of birth.'),
  { key: 'tags', group: 'personal', label: 'Tags', type: 'text', optional: true, hint: 'Such as newcomer or veteran, with a comma between them. For awards and championship tables of their own; a tag is shown behind the name.' }, // prettier-ignore
  { key: 'club', group: 'personal', label: 'Club', type: 'text', maxLength: 60, optional: true, hint: 'Shown with the entries. A side award can be for the drivers of one club.' }, // prettier-ignore
  { key: 'notes', group: 'personal', label: 'Notes', type: 'longtext', optional: true }
];
const CAR_FIELDS = [
  { key: 'firstRallied', group: 'rally', label: 'First rallied (year)', type: 'number', min: 1900, max: 2100, step: 1, optional: true, hint: 'The year the real car first rallied: it says which class the car fits.' }, // prettier-ignore
  { key: 'rearAxleMm', group: 'rally', label: 'Rear axle width (mm)', type: 'number', min: 0, step: 'any', optional: true, hint: 'Over the tyres, as at scrutineering.' }, // prettier-ignore
  yes('rtr', 'rally', 'Ready-to-run car', 'As it comes out of the box. For the award for the best ready-to-run car.'),
  // ('yes' is an inline motor, as it was when this was a switch; '' is not known, which is not a refusal)
  { key: 'motorInline', group: 'rally', label: 'Motor position', type: 'select', ui: 'seg', default: '', options: [['', 'Not filled in'], ['yes', 'Inline'], ['angled', 'Angled'], ['sidewinder', 'Sidewinder']], hint: 'Inline lies along the car, a sidewinder across it, angled in between. A class can ask for it.' }, // prettier-ignore
  // ('yes' is no magnet, as it was when this was a tick)
  { key: 'noMagnet', group: 'rally', label: 'Magnet', type: 'select', ui: 'seg', default: '', options: [['', 'Not filled in'], ['yes', 'No magnet'], ['no', 'Has a magnet']], hint: 'A class that does not allow magnets looks at this.' }, // prettier-ignore
  { key: 'setups', group: 'rally', label: 'Setups', type: 'rallysetups', optional: true, default: [], hint: 'Name what you change between stages, such as "Snow" or "Tarmac". A run remembers the setup it was driven with.' } // prettier-ignore
];
const CAR_RAIL = { id: 'rally', title: 'Rally', open: true, ask: 'The class rules look at these, and the setups you run.', icon: 'flag', groups: ['rally'] }; // prettier-ignore
const CAR_GROUP = { id: 'rally', title: 'Rally', note: 'First year, rear axle, ready-to-run and the setups', open: true };

// ---- rulebooks: a field per rule ----
const ICONS: Record<string, string> = { run: 'flag', timing: 'timing', groups: 'users', results: 'star', entries: 'layers', penalties: 'penalty', awards: 'star', powerStage: 'bolt', champ: 'championship', control: 'check', game: 'dice', show: 'screen' }; // prettier-ignore
const copy = (v: unknown) => JSON.parse(JSON.stringify(v));
const rulebooks = {
  label: 'Rulebook',
  plural: 'Rulebooks',
  title: ['name'],
  extra: false,
  linked: false,
  card: ['note'],
  list: ['name', 'note'],
  groups: [
    { id: 'basics', title: 'Basics', note: 'The name of the rulebook', open: true },
    ...Rules.GROUPS.map(g => ({ id: g.id, title: g.label, note: '' }))
  ],
  rail: [
    { id: 'basics', title: 'The rulebook', open: true, ask: 'What it is called and what it is for.', icon: 'rules', groups: ['basics'] },
    ...Rules.GROUPS.map(g => ({ id: g.id, title: g.label, ask: 'A new rulebook starts as the Default rulebook.', icon: ICONS[g.id] || 'rules', groups: [g.id] })) // prettier-ignore
  ],
  used: { entity: 'events', key: 'rulebookId' },
  fields: [
    { key: 'name', group: 'basics', label: 'Name', type: 'text' },
    { key: 'note', group: 'basics', label: 'Note', type: 'longtext', optional: true },
    ...Rules.SCHEMA.map(f => ({ key: f.path, group: f.group, label: f.label, type: 'rallyrule', default: copy(Rules.get(Rules.DEFAULT, f.path)) })) // prettier-ignore
  ]
};

// ---- events: the event of the engine, with what only the database keeps ----
const events = {
  label: 'Rally',
  plural: 'Rallies',
  title: ['name'],
  extra: false,
  linked: false,
  image: 'picture',
  card: ['date', 'venue', 'rulebookId', 'state'],
  list: ['name', 'date', 'venue', 'rulebookId', 'state'],
  groups: [
    { id: 'basics', title: 'Basics', note: 'Name, date, place and rulebook', open: true },
    { id: 'stages', title: 'Stages and classes', note: 'The stages in the order of the rally, and the classes', open: true },
    { id: 'entries', title: 'Entries', note: 'Who drives which car', open: true },
    { id: 'plan', title: 'Groups and rotation', note: 'Which group is where in every slot' },
    { id: 'rules', title: 'Rules of this rally', note: 'What differs from the rulebook at this rally only' },
    { id: 'extras', title: 'Picture and notes', note: '' }
  ],
  rail: [
    { id: 'basics', title: 'The rally', open: true, ask: 'When and where it is, and its rulebook.', icon: 'flag', groups: ['basics'] },
    { id: 'stages', title: 'Stages and classes', open: true, ask: 'Which stages, in which order.', icon: 'pin', groups: ['stages'] },
    { id: 'entries', title: 'Entries', open: true, ask: 'Who drives which car, and who has checked in.', icon: 'car', groups: ['entries'] }, // prettier-ignore
    { id: 'plan', title: 'Groups and rotation', open: true, ask: 'Which group is on which stage in every slot.', icon: 'rotation', groups: ['plan'] }, // prettier-ignore
    { id: 'rules', title: 'Rules of this rally', ask: 'Only what differs from the rulebook.', icon: 'rules', groups: ['rules'] },
    { id: 'extras', title: 'Picture and notes', optional: true, ask: 'For the lists and your own memory.', icon: 'layers', groups: ['extras'] } // prettier-ignore
  ],
  fields: [
    { key: 'name', group: 'basics', label: 'Name', type: 'text' },
    { key: 'date', group: 'basics', label: 'Date', type: 'date' },
    { key: 'venue', group: 'basics', label: 'Place', type: 'text', optional: true },
    { key: 'rulebookId', group: 'basics', label: 'Rulebook', type: 'ref', ref: 'rulebooks', default: 'default', blank: 'Default rulebook' },
    { key: 'startWall', group: 'basics', label: 'Start of the first slot', type: 'rallystart', optional: true, default: null },
    { key: 'state', group: 'basics', label: 'State', type: 'rallystate', default: 'setup' },
    { key: 'stages', group: 'stages', label: 'Stages, in order', type: 'rallystages', ref: 'tracks', default: [] },
    { key: 'classes', group: 'stages', label: 'Classes', type: 'rallyclasses', ref: 'raceclasses', default: [] },
    { key: 'powerStage', group: 'stages', label: 'Power stage', type: 'rallypower', optional: true, default: null, hint: 'The stage that gives extra championship points, when the rulebook has a power stage.' }, // prettier-ignore
    { key: 'entries', group: 'entries', label: 'Entries', type: 'rallyentries', default: [] },
    { key: 'rotation', group: 'plan', label: 'Groups and rotation', type: 'rallyplan', default: null },
    { key: 'overrides', group: 'rules', label: 'Rules of this rally', type: 'rallyrules', scope: 'event', default: {} },
    { key: 'picture', group: 'extras', label: 'Picture', type: 'image', optional: true },
    { key: 'notes', group: 'extras', label: 'Notes', type: 'longtext', optional: true }
  ]
};
module.exports = {
  STAGE_GROUPS,
  STAGE_RAIL,
  STAGE_FIELDS,
  CLASS_FIELDS,
  DRIVER_FIELDS,
  CAR_FIELDS,
  CAR_RAIL,
  CAR_GROUP,
  rulebooks,
  events
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
