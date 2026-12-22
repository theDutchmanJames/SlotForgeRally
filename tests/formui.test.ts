// The controls of the Race Setup form (1.70.0, renderer/formui.js): a switch, a row of buttons, cards, a row of boxes for the points and the picker (Kind, Format, Swaps).
// They are only a face for the settings that were there before, so the main thing to prove is that nothing that is stored changed: every setting of the race setup has the type, group, default and values
// that it had in 1.69.0 (the list below is that version, kept here), and an old setup opens with the same answers.
require('../renderer/listnum.js'); // (the list of the points is read by it, as in the app)
const F = require('../renderer/formui.js'), W = require('../renderer/setupwords.js'), schema = require('../schema.js'); const Tw = require('../renderer/tyrewear.js'), Icons = require('../renderer/icons.js');
/** a field of a kind of record in schema.js, with the parts of a form control (formui.js) that these tests read */
interface FormSchemaField extends SF.SchemaPickFieldDef {
  ask?: string;
  /** the form control: 'switch', 'seg', 'cards', 'boxes', 'kind', ... */
  ui?: string;
  /** the values a row of buttons or cards offers (all options when missing) */
  offer?: string[];
  /** a switch's On value */
  on?: string;
  /** a card's picture, by value */
  icons?: Record<string, string>;
  suffix?: string;
  full?: boolean;
}
/** a FormSchemaField that is a choice (it has its options: a switch, a row of buttons, cards) */
interface FormChoiceField extends FormSchemaField {
  options: string[][];
}
/** a FormSchemaField that is asked only at times (it has a showIf) */
interface FormShownField extends FormSchemaField {
  showIf: Record<string, unknown[]>[];
}
/** a FormChoiceField that offers only some of its options */
interface FormOfferField extends FormChoiceField {
  offer: string[];
}
/** a setting as an older version stored it (the lists below): its type, group, default, the values to choose from and its showIf as JSON */
type FormSnapEntry = [string, string, unknown, string[] | null, string | null];
let fails = 0; const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const fields = schema.racesetups.fields, fld = (k: string) => fields.find((f: FormSchemaField) => f.key === k);
const one = (k: string) => ({ ...fld(k), id: k });
const icon = (n: string) => '<svg data-icon="' + n + '"></svg>';
const html = (k: string, v?: string, extra?: Record<string, unknown>) => F.field(one(k), v, { label: fld(k).ask || fld(k).label, hint: fld(k).hint, icon, picker: W.PICKER, parts: W.parts({ sessionType: v }), ...(extra || {}) });

// ---- nothing that is stored changed ----
ok('the Race Setup schema has uniquely named settings, including every current race system in the planned order', new Set(fields.map((f: FormSchemaField) => f.key)).size === fields.length && ['fuelRules', 'penaltySystem', 'damageSystem', 'tyreWear', 'weather'].map(k => fields.findIndex((f: FormSchemaField) => f.key === k)).every((n, i, a) => n >= 0 && (!i || n > a[i - 1])));
ok('...Start and flags owns red-flag, first-lap and Track Call behaviour, with safe defaults (2.4.0)', fld('redFlagSeconds').group === 'start' && fld('firstLap').group === 'start' && fld('trackCallAction').group === 'call' && fld('redFlagSeconds').default === 0 && fld('restartAfterRed').options.map((o: string[]) => o[0]).join() === 'resume,countdown' && fld('firstLap').options.map((o: string[]) => o[0]).join() === 'skip,count' && fld('trackCallAction').options.map((o: string[]) => o[0]).join() === 'yellowred,yellow,red,power,none');
ok('...each stored choice has a valid default and every conditional field refers to a setting in this same setup', fields.filter((f: FormSchemaField) => f.options).every((f: FormChoiceField) => f.default === undefined || f.options.some((o: string[]) => o[0] === f.default)) && fields.filter((f: FormSchemaField) => f.showIf).every((f: FormShownField) => f.showIf.every((rule: Record<string, unknown[]>) => Object.keys(rule).every(k => !!fld(k)))));
ok('the settings that are shown only at times still have their showIf (no showIf names a retired kind of session)', fields.filter((f: FormSchemaField) => f.showIf).length > 40 && fields.filter((f: FormSchemaField) => f.showIf).every((f: FormShownField) => !/endurance|tokens/.test(JSON.stringify(f.showIf))));

// ---- which settings have which control ----
const ui = fields.filter((f: FormSchemaField) => f.ui);
ok('every control is one the form knows, and a setting has only the controls that fit: switches have exactly two choices and say which is On; buttons and cards offer values that exist; boxes are for a list of numbers; the picker is for the session type',
  ui.every((f: FormSchemaField) => F.has(f.ui)) && ui.filter((f: FormSchemaField) => f.ui === 'switch').every((f: FormChoiceField) => f.options.length === 2 && f.options.some((o: string[]) => o[0] === f.on))
  && ui.filter((f: FormSchemaField) => f.offer).every((f: FormOfferField) => f.offer.every((k: string) => f.options.some((o: string[]) => o[0] === k))) && ui.filter((f: FormSchemaField) => f.ui === 'boxes').every((f: FormSchemaField) => f.type === 'numberlist') && ui.filter((f: FormSchemaField) => f.ui === 'kind').map((f: FormSchemaField) => f.key).join() === 'sessionType');
ok('the switches cover the simple yes/no choices, including the two Track Call power behaviours and the track power at the start', ui.filter((f: FormSchemaField) => f.ui === 'switch').map((f: FormSchemaField) => f.key).join() === 'heatEven,breakAuto,dropWorst,trackCallYellowPower,trackCallRedPower,startPower');
ok('...a short choice is a row of buttons and a choice that needs a line is cards, and the points are boxes', ui.filter((f: FormSchemaField) => f.ui === 'seg').map((f: FormSchemaField) => f.key).join() === 'soloSwitch,participants,teamDriver,raceBy,heatBy,compareBy,endRule,countBy,finals'
  && ui.filter((f: FormSchemaField) => f.ui === 'cards').map((f: FormSchemaField) => f.key).join() === 'heatPlan,resultBy,resultByTime' && ui.filter((f: FormSchemaField) => f.ui === 'boxes').map((f: FormSchemaField) => f.key).join() === 'points');
ok('every card has a line under its name, and the buttons are short (no option of a row of buttons is longer than 40 characters)', ui.filter((f: FormSchemaField) => f.ui === 'cards').every((f: FormChoiceField) => (f.offer || f.options.map((o: string[]) => o[0])).every((k: string) => f.options.find((o: string[]) => o[0] === k)![2])) && ui.filter((f: FormSchemaField) => f.ui === 'seg').every((f: FormChoiceField) => (f.offer || f.options.map((o: string[]) => o[0])).every((k: string) => f.options.find((o: string[]) => o[0] === k)![1].length <= 40)));
ok('every other kind of item has no such control: only the Race Setup form (1.70.0) and the forms of the penalty and damage systems (1.73.0), the weather system (1.74.0), the tyre wear system (1.75.0), the fuel system (1.76.0) and the rally fields of a stage, a car and a driver use them', Object.keys(schema).filter(e => !['racesetups', 'penaltysystems', 'damagesystems', 'weathersystems', 'tyrewearsystems', 'fuelrules', 'tracks', 'slotcars', 'drivers'].includes(e)).every(e => schema[e].fields.every((f: FormSchemaField) => !f.ui)));
{ // Penalty and Damage systems
  const pu = schema.penaltysystems.fields.filter((f: FormSchemaField) => f.ui), du = schema.damagesystems.fields.filter((f: FormSchemaField) => f.ui);
  const rule = schema.penaltysystems.fields.find((f: FormSchemaField) => f.key === 'ruleMode'), stop = schema.damagesystems.fields.find((f: FormSchemaField) => f.key === 'stop');
  ok('the penalty system has consequence cards and its two disqualification switches; damage retains stop cards and its Car Failures switch', pu.map((f: FormSchemaField) => f.ui + ':' + f.key).join() === 'cards:ruleMode,switch:dqOn,switch:dqUnserved' && du.map((f: FormSchemaField) => f.ui + ':' + f.key).join() === 'cards:stop,switch:failuresOn');
  ok('...every control is known and the consequence and pit-stop cards have explanatory lines and icons', [...pu, ...du].every(f => F.has(f.ui)) && [rule, stop].every(f => f.options.every((o: string[]) => o[2] && f.icons[o[0]])));
}

// ---- a row of buttons ----
{ const h = html('raceBy', 'time');
  ok('a row of buttons has a button for each choice, the chosen one is on and says so (pressed buttons in a group with the question as its name)', (h.match(/<button /g) || []).length === 3 && /class="fu-b on" aria-pressed="true" data-pick="raceBy" data-val="time"/.test(h) && /class="fu-b" aria-pressed="false" data-pick="raceBy" data-val="laps"/.test(h) && h.includes('role="group"') && h.includes('aria-labelledby="ql-raceBy"') && h.includes('id="ql-raceBy">The race is over after<'));
  ok('...the setting itself stays in the form as a hidden select with every value (also the ones that are not offered), so the form reads and saves it as before', h.includes('<select id="f-raceBy" hidden') && (h.match(/<option /g) || []).length === 3 && /<option value="time" selected>/.test(h) && h.includes('data-key="raceBy"'));
  ok('a setting that has no value yet shows its first choice, as the select of the form always did', /class="fu-b on"[^>]*data-val="laps"/.test(html('raceBy', undefined)));
  ok('words are escaped: a label with a tag in it cannot add markup', !F.field({ ...one('raceBy'), options: [['laps', '<img src=x>'], ['time', 'Time']] }, 'laps', { label: '<b>x</b>', hint: '"quote" & <i>' }).match(/<img|<b>x|<i>/) );
}
// ---- cards ----
{ const h = html('resultBy', 'points');
  ok('cards show the name and the line of each choice, in the order the setting offers them (points first), and the chosen one is on with a tick', h.indexOf('data-val="points"') < h.indexOf('data-val="laps"') && h.indexOf('data-val="laps"') < h.indexOf('data-val="time"') && h.includes('<b>Most points</b>') && h.includes('Points for the position in every heat.') && /class="fu-card on"[^>]*data-val="points"/.test(h) && h.includes('data-icon="check"') && h.includes('fu-cardfield full'));
  ok('...and a card has the same hidden select, with the values of before', /<select id="f-resultBy" hidden/.test(h) && (h.match(/<option /g) || []).length === 3 && /<option value="points" selected>/.test(h));
  ok('the winner of heats of a time has its own cards: points, then most laps then total time, then most laps', ((t) => t.indexOf('data-val="points"') < t.indexOf('data-val="lapstime"') && t.indexOf('data-val="lapstime"') < t.indexOf('data-val="laps"'))(html('resultByTime', 'lapstime')) && /class="fu-card on"[^>]*data-val="lapstime"/.test(html('resultByTime', 'lapstime')));
  ok('the four ways to plan heats are four cards with a line each', ((t) => (t.match(/<button /g) || []).length === 4 && t.includes('You set how many heats each driver races.') && t.includes('Round robin: every pair of drivers races together.'))(html('heatPlan', 'perdriver')));
}
// ---- a switch ----
{ const off = html('dropWorst', 'no'), on = html('dropWorst', 'yes');
  ok('a switch is one button that says whether it is on (aria-checked), which value On stores and which Off stores; its text is the question, with the hint under it', /role="switch" class="fu-sw" aria-checked="false"/.test(off) && /class="fu-sw on" aria-checked="true"/.test(on) && /data-pick="dropWorst" data-on="yes" data-off="no"/.test(off) && off.includes('Drop the worst heat of every driver') && off.includes('aria-describedby="hn-dropWorst"') && off.includes('id="hn-dropWorst"'));
  ok('...the hidden select keeps both values, and the one that is stored is chosen', /<option value="yes" selected>/.test(on) && /<option value="no" selected>/.test(off) && (off.match(/<option /g) || []).length === 2);
  ok('...a switch that stores on and off works too: the track power at the start', /data-on="on" data-off="off"/.test(html('startPower', 'off')) && !/class="fu-sw on"/.test(html('startPower', 'off')) && /class="fu-sw on"/.test(html('startPower', 'on')));
  ok('...the text of a switch can differ from the name of the setting (the track power switch asks it as a sentence)', html('startPower', 'on').includes('The track has power while the start lights count down') && fld('startPower').label.startsWith('Track power when a race starts'));
}
// ---- boxes ----
{ const h = html('points', '10, 8, 6');
  ok('the points are one box for each place, 1st first, with the numbers in them; the list is also kept as text in a hidden field, as it always was', (h.match(/<input type="number"/g) || []).length === 3 && h.includes('<small>1st</small>') && h.includes('<small>3rd</small>') && /data-pb="0" value="10"/.test(h) && /data-pb="2" value="6"/.test(h) && /<input id="f-points" type="text" hidden[^>]*value="10, 8, 6">/.test(h));
  ok('the places are named 1st, 2nd, 3rd, 4th, 11th, 12th, 21st', [1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(F.nth).join() === '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd,23rd');
  ok('a list is read whatever separates it, also from the stored text (a decimal comma too), and written back as "10, 8, 6"', F.listOf('10,8,6').join() === '10,8,6' && F.listOf('10, 8, 6').length === 3 && F.listOf('10 8 6').length === 3 && F.listOf('1,5, 1').join('|') === '1.5|1' && F.joinList(['10', '8', '6']) === '10, 8, 6' && F.listOf('').length === 0);
  ok('a place can be added (it goes on counting down from the last, never below 0) and taken away (the last one, never the only one)', F.addPlace(['10', '8', '1']).join() === '10,8,1,0' && F.addPlace(['10', '8']).join() === '10,8,7' && F.addPlace(['0']).join() === '0,0' && F.addPlace(['0.5']).join() === '0.5,0' && F.addPlace(['2,5']).join() === '2,5,1.5' && F.addPlace([]).join() === '0' && F.dropPlace(['10', '8']).join() === '10' && F.dropPlace(['10']).join() === '10');
  ok('...at most 12 places can be added (the buttons say so), and a list that has more is shown whole', /id="pb-add-points"[^>]*disabled/.test(html('points', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12')) && !/id="pb-add-points"[^>]*disabled/.test(h) && (html('points', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14').match(/<input type="number"/g) || []).length === 14 && /id="pb-drop-points"[^>]*disabled/.test(html('points', '5')) && !/id="pb-drop-points"[^>]*disabled/.test(h));
  ok('the boxes of the list can be drawn again after a place is added', F.boxRows('points', ['3', '2']).includes('data-pbf="points" data-pb="1" value="2"'));
}
// ---- a system switch ----
{ const sw = { ...schema.damagesystems.fields.find((f: FormSchemaField) => f.key === 'failuresOn'), id: 'failuresOn' }, sh = F.field(sw, 'on', { label: sw.ask, hint: 'h', icon });
  ok('a switch of the damage system: Car Failures is on when it stores "on", and says what it asks in a sentence', /class="fu-sw on" aria-checked="true"[^>]*data-on="on" data-off="off"/.test(sh) && sh.includes('Cars get failures at random during a race') && /<option value="off">/.test(sh));
}
// ---- the picker ----
{ const race = html('sessionType', 'race'), practice = html('sessionType', 'practice'), heats = html('sessionType', 'heats');
  // a card for each kind (four to a row)
  ok('the picker has four cards for the kind, with the words of the design, and no switch for driver swaps', (race.match(/data-kind="/g) || []).length === 4 && race.includes('fu-cards fu-c4') && !race.includes('data-format="') && !race.includes('data-swaps') && ['Free practice', 'Race', 'Heats', 'Solo'].every(w => race.includes('<b>' + w + '</b>')) && race.includes('Kind of session'));
  ok('...the card that is chosen is on', ([['race', race], ['heats', heats], ['practice', practice]] as const).every(([k, h]) => new RegExp('class="fu-card on"[^>]*data-kind="' + k + '"').test(h) && (h.match(/fu-card on/g) || []).length === 1));
  ok('...and the picker is a face for the session type, which stays in the form as a hidden select with its values', /<select id="f-sessionType" hidden/.test(race) && (race.match(/<option /g) || []).length === schema.racesetups.fields.find((f: FormSchemaField) => f.key === 'sessionType').options.length && /<option value="race" selected>/.test(race));
}
// ---- the Weather system (1.74.0): units that follow a choice, switches three to a row, numbers in a table ----
{ const wf = schema.weathersystems.fields, wk = (k: string) => ({ ...wf.find((f: FormSchemaField) => f.key === k), id: k });
  const sa = wk('startAt'), sf = wk('startFrom'), st = wk('startTo');
  ok('the rain starts after [8] {unit}: the unit of a sentence can be "{unit}", then it is the word that the form chose (laps), marked so that the form can write it again', F.UNIT === '{unit}' && sa.sentence[1] === '{unit}' && (h => /<input id="f-startAt" type="number"[^>]*value="8"[^>]*><span data-unitword="1">laps<\/span>/.test(h) && h.includes('<span>The rain starts after</span>'))(F.field(sa, 8, { label: sa.label, unitWord: 'laps' })));
  ok('...in minutes it says minutes, and without a word it says laps (the standard)', /<span data-unitword="1">minutes<\/span>/.test(F.field(sa, 8, { label: 'l', unitWord: 'minutes' })) && /<span data-unitword="1">laps<\/span>/.test(F.field(sa, 8, { label: 'l' })) && !/undefined|null/.test(F.field(sa, 8, { label: 'l' })));
  ok('...a sentence of two numbers has {unit} on both (earliest and latest), and the words between them stay words', (h => (h.match(/data-unitword="1"/g) || []).length === 2 && h.includes('<span>The rain starts at the earliest after</span>') && h.includes('<span>and at the latest after</span>') && /id="f-startFrom"[^>]*value="5"/.test(h) && /id="f-startTo"[^>]*value="12"/.test(h))(F.field(sf, 5, { label: 'l', unitWord: 'laps', partner: { f: st, v: 12 } })));
  ok('...a unit that is an ordinary word is still an ordinary word (no mark), and a word is escaped', F.unitSpan('points', {}) === '<span>points</span>' && F.unitSpan('<b>', {}) === '<span>&lt;b&gt;</span>' && F.unitSpan('{unit}', { unitWord: '<i>' }) === '<span data-unitword="1">&lt;i&gt;</span>' && F.unitSpan('{unit}') === '<span data-unitword="1">laps</span>');
  // the words are written again
  const u1 = { textContent: 'laps', dataset: {} }, u2 = { textContent: 'laps', dataset: {} }, c1 = { textContent: '°C', dataset: { condunit: 'temp' } }, c2 = { textContent: 'km/h', dataset: { condunit: 'speed' } }, c3 = { textContent: 'x', dataset: { condunit: 'other' } };
  const root = { querySelectorAll: (sel: string) => (sel === '[data-unitword]' ? [u1, u2] : sel === '[data-condunit]' ? [c1, c2, c3] : []) };
  F.syncUnits(root, { unit: 'minutes', temp: '°F', speed: 'mph' });
  ok('after a change the words of the units are written again: laps become minutes everywhere, degrees and speed follow the chosen units, a unit that is not told is left alone', u1.textContent === 'minutes' && u2.textContent === 'minutes' && c1.textContent === '°F' && c2.textContent === 'mph' && c3.textContent === 'x');
  F.syncUnits(root, { unit: 'laps' });
  ok('...a word that is not given is not touched (laps back, degrees stay), and a form that has nothing to draw on is no problem', u1.textContent === 'laps' && c1.textContent === '°F' && (() => { u1.textContent = 'minutes'; c1.textContent = '°F'; F.syncUnits(root, { temp: '°C' }); return u1.textContent === 'minutes' && c1.textContent === '°C'; })() && (() => { try { F.syncUnits(null, { unit: 'laps' }); F.syncUnits({}, { unit: 'laps' }); F.syncUnits(root); F.syncUnits(root, null); return true; } catch (e) { return false; } })());
  // the number with a suffix and the cells of a table
  const cf = wk('cloudyFor'), rf = wk('react');
  ok('the number of a setting can have the unit of the choice as its suffix: "2 {unit}" is drawn in a small label, not in the number', cf.suffix === '{unit}' && rf.suffix === 'laps');
  ok('a number in a table has the control "cell", which draws nothing (the table draws it), for the hindrance table and for the conditions', ['dryOnDry', 'wetOnInter', 'clearingOnWet', 'trackTempDry', 'windDirClearing'].every(k => F.has(wk(k).ui) && wk(k).ui === 'cell' && F.field(wk(k), 5, { label: 'l' }) === ''));
  const hs = wk('hTank'), hu = wk('hUse');
  ok('a switch with third:true shares a row with two others: it is a switch field without the whole width; an ordinary switch has the whole width', hs.third === true && hu.third === true && wk('hinder').third === undefined && /class="[^"]*fu-switchfield"/.test(F.field(hs, 'off', { label: 'l', icon })) && !/fu-switchfield full/.test(F.field(hs, 'off', { label: 'l', icon })) && /fu-switchfield full/.test(F.field(wk('hinder'), 'on', { label: 'l', icon })));
  ok('the choices of the weather form: cards for when the rain starts (three), buttons for the unit, the length of the rain, the heats, the tyres and the units of the conditions', wk('startMode').ui === 'cards' && wk('startMode').options.length === 3 && ['unit', 'rainMode', 'sameInHeats', 'cloudyTyre', 'clearingTyre', 'repeat', 'units'].every(k => wk(k).ui === 'seg') && wk('hinder').ui === 'switch' && wk('hinder').on === 'on');
  ok('...a card is drawn with its picture and its line, and the one that is chosen is on', (h => /class="fu-card on"[^>]*data-val="random"/.test(h) && (h.match(/class="fu-card( on)?"/g) || []).length === 3 && (h.match(/<span class="fu-ci"><svg data-icon="(clock|dice|racesetups)"/g) || []).length === 3 && h.includes('Somewhere between two limits you choose.'))(F.field(wk('startMode'), 'random', { label: 'l', icon })));
}
// ---- nothing that is stored changed in the Weather system either (1.74.0) ----
{ const WSNAP: Record<string, FormSnapEntry> = {"name":["text","basics",null,null,null],"unit":["select","basics","laps",["laps","time"],null],"startMode":["select","forecast","point",["point","random","director"],null],"startAt":["number","forecast",8,null,"[{\"startMode\":[\"point\"]}]"],"startFrom":["number","forecast",5,null,"[{\"startMode\":[\"random\"]}]"],"startTo":["number","forecast",12,null,"[{\"startMode\":[\"random\"]}]"],"rainMode":["select","forecast","fixed",["fixed","random"],"[{\"startMode\":[\"point\",\"random\"]}]"],"rainFor":["number","forecast",6,null,"[{\"startMode\":[\"point\",\"random\"],\"rainMode\":[\"fixed\"]}]"],"rainMin":["number","forecast",4,null,"[{\"startMode\":[\"point\",\"random\"],\"rainMode\":[\"random\"]}]"],"rainMax":["number","forecast",10,null,"[{\"startMode\":[\"point\",\"random\"],\"rainMode\":[\"random\"]}]"],"cloudyFor":["number","forecast",2,null,"[{\"startMode\":[\"point\",\"random\"]}]"],"clearingFor":["number","forecast",2,null,"[{\"startMode\":[\"point\",\"random\"]}]"],"sameInHeats":["select","forecast","same",["same","new"],"[{\"startMode\":[\"random\"]},{\"startMode\":[\"point\"],\"rainMode\":[\"random\"]}]"],"cloudyTyre":["select","tyres","wet",["wet","inter"],null],"clearingTyre":["select","tyres","dry",["dry","inter"],null],"react":["number","tyres",2,null,null],"wetPoints":["number","tyres",2,null,null],"dryPoints":["number","tyres",2,null,null],"repeat":["select","tyres","once",["once","every"],null],"hinder":["select","hinder","on",["on","off"],null],"hUse":["select","hinder","on",["on","off"],"[{\"hinder\":[\"on\"]}]"],"hRate":["select","hinder","on",["on","off"],"[{\"hinder\":[\"on\"]}]"],"hTank":["select","hinder","off",["off","on"],"[{\"hinder\":[\"on\"]}]"],"dryOnDry":["number","hinder",0,null,"[{\"hinder\":[\"on\"]}]"],"dryOnInter":["number","hinder",10,null,"[{\"hinder\":[\"on\"]}]"],"dryOnWet":["number","hinder",20,null,"[{\"hinder\":[\"on\"]}]"],"cloudyOnDry":["number","hinder",0,null,"[{\"hinder\":[\"on\"]}]"],"cloudyOnInter":["number","hinder",5,null,"[{\"hinder\":[\"on\"]}]"],"cloudyOnWet":["number","hinder",10,null,"[{\"hinder\":[\"on\"]}]"],"wetOnDry":["number","hinder",25,null,"[{\"hinder\":[\"on\"]}]"],"wetOnInter":["number","hinder",10,null,"[{\"hinder\":[\"on\"]}]"],"wetOnWet":["number","hinder",0,null,"[{\"hinder\":[\"on\"]}]"],"clearingOnDry":["number","hinder",10,null,"[{\"hinder\":[\"on\"]}]"],"clearingOnInter":["number","hinder",0,null,"[{\"hinder\":[\"on\"]}]"],"clearingOnWet":["number","hinder",10,null,"[{\"hinder\":[\"on\"]}]"],"units":["select","conditions","metric",["metric","imperial"],null],"trackTempDry":["number","conditions",30,null,null],"airTempDry":["number","conditions",24,null,null],"windSpeedDry":["number","conditions",10,null,null],"windDirDry":["number","conditions",225,null,null],"trackTempCloudy":["number","conditions",25,null,null],"airTempCloudy":["number","conditions",20,null,null],"windSpeedCloudy":["number","conditions",16,null,null],"windDirCloudy":["number","conditions",250,null,null],"trackTempWet":["number","conditions",17,null,null],"airTempWet":["number","conditions",15,null,null],"windSpeedWet":["number","conditions",22,null,null],"windDirWet":["number","conditions",270,null,null],"trackTempClearing":["number","conditions",21,null,null],"airTempClearing":["number","conditions",17,null,null],"windSpeedClearing":["number","conditions",14,null,null],"windDirClearing":["number","conditions",295,null,null]};
  const ws = schema.weathersystems.fields.filter((f: FormSchemaField) => !['wxtimeline', 'wxhinder', 'wxcond'].includes(f.type!));
  ok('the weather system has the same 52 settings as in 1.73.0, in the same order (the bar and the two tables of the new form are drawn, not stored)', ws.length === 52 && ws.map((f: FormSchemaField) => f.key).join() === Object.keys(WSNAP).join());
  ok('...each with the same type, group and default, the same values to choose from (in the same order) and the same rule for when it is asked', ws.every((f: FormSchemaField) => { const a = WSNAP[f.key]; return a[0] === f.type && a[1] === f.group && JSON.stringify(a[2]) === JSON.stringify(f.default === undefined ? null : f.default) && JSON.stringify(a[3]) === JSON.stringify(f.options ? f.options.map((o: string[]) => o[0]) : null) && a[4] === (f.showIf ? JSON.stringify(f.showIf) : null); }));
  ok('...and the three things that are only drawn are not settings: they have a type of their own, and every setting they draw is one of the 52', schema.weathersystems.fields.filter((f: FormSchemaField) => ['wxtimeline', 'wxhinder', 'wxcond'].includes(f.type!)).map((f: FormSchemaField) => f.key).join() === 'wxLine,wxHinder,wxCond' && schema.weathersystems.fields.filter((f: FormSchemaField) => f.ui === 'cell').length === 28 && schema.weathersystems.fields.filter((f: FormSchemaField) => f.ui === 'cell').every((f: FormSchemaField) => WSNAP[f.key]));
}
// ---- the Tyre wear system (1.75.0): switches, cards and buttons, and nothing that is stored changed ----
{ const tf = schema.tyrewearsystems.fields, tk = (k: string) => ({ ...tf.find((f: FormSchemaField) => f.key === k), id: k });
  ok('the tyre wear form keeps its established controls',
    tk('unit').ui === 'seg' && tk('unit').full === true && ['practice', 'effect', 'eUse', 'eRate', 'eTank', 'mandTwo'].every(k => tk(k).ui === 'switch' && tk(k).on === 'on') && ['zero', 'stop', 'mandPenalty', 'setsMode'].every(k => tk(k).ui === 'cards') && tf.filter((f: FormSchemaField) => f.ui).length === 12);
  ok('...a switch has two choices and says which is On; the three ways to hinder and the two places share a row (third), the effect and the second dry tyre have the whole width', tf.filter((f: FormSchemaField) => f.ui === 'switch').every((f: FormChoiceField) => f.options.length === 2 && f.options.some((o: string[]) => o[0] === f.on)) && ['practice', 'eUse', 'eRate', 'eTank'].every(k => tk(k).third === true) && !tk('effect').third && !tk('mandTwo').third);
  ok('...every card has a line under its name, and the buttons are short; the values to choose from are those of the code, in the same order', tf.filter((f: FormSchemaField) => f.ui === 'cards').every((f: FormChoiceField) => f.options.every((o: string[]) => o[2])) && tf.filter((f: FormSchemaField) => f.ui === 'seg').every((f: FormChoiceField) => f.options.every((o: string[]) => o[1].length <= 40))
    && JSON.stringify(tk('zero').options.map((o: string[]) => o[0])) === JSON.stringify(Tw.ZERO.map((o: string[]) => o[0])) && JSON.stringify(tk('mandPenalty').options.map((o: string[]) => o[0])) === JSON.stringify(Tw.MAND_PENALTIES.map((o: string[]) => o[0])) && JSON.stringify(tk('setsMode').options.map((o: string[]) => o[0])) === JSON.stringify(Tw.SETS_MODES.map((o: string[]) => o[0])));
  ok('...the cards of the stop have a picture for each choice (the same two as the damage system), the others have none', Object.keys(tk('stop').icons).join() === 'overlap,add' && !tk('zero').icons && !tk('setsMode').icons);
  ok('a number with a unit has it as its suffix: seconds, stops, points and percents (a sentence of words next to the box, not in the label)', ['changeSeconds', 'mandSeconds'].every(k => tk(k).suffix === 'seconds') && tk('mandStops').suffix === 'stops' && ['zeroPoints', 'mandPoints'].every(k => tk(k).suffix === 'points') && ['warn', 'crit', 'call1', 'call2', 'call3'].every(k => tk(k).suffix === '%') && tf.filter((f: FormSchemaField) => f.suffix).every((f: FormSchemaField) => !/\(%\)|\(seconds\)/.test(f.label!)));
}
{
  const ts = schema.tyrewearsystems.fields, tk = (k: string) => ts.find((f: FormSchemaField) => f.key === k);
  ok('the tyre wear system keeps the established settings and adds optional temperature settings after the tyre table', ts.length === 27 && ts.map((f: FormSchemaField) => f.key).slice(0, 6).join() === 'name,unit,practice,tyres,tempOn,temperature' && ['mult', 'effect', 'stop', 'sets', 'warn'].every(tk));
  ok('...retired pace controls are absent', !tk('paceWear') && !tk('paceStrength'));
  ok('2.4.0 ...the rail has six sections (Wear holds Counting and Tyres; Pit stops and sets holds the tyre change, the sets and the mandatory stops), every group in one of them, without duplicate pace controls, and the Used by box still asks race setups for their tyre-wear system', schema.tyrewearsystems.rail.map((r: SF.SchemaRailDef) => r.id).join() === 'basics,effect,pit,warn,temperature,weather' && schema.tyrewearsystems.rail.map((r: SF.SchemaRailDef) => r.groups.join('+')).join() === 'basics+tyres,effect,pit+sets+mand,warn,temperature,weather' && schema.tyrewearsystems.groups.every((g: { id: string }) => schema.tyrewearsystems.rail.some((r: SF.SchemaRailDef) => r.groups.includes(g.id))) && schema.tyrewearsystems.used.entity === 'racesetups' && schema.tyrewearsystems.used.key === 'tyreWear' && schema.racesetups.fields.some((f: FormSchemaField) => f.key === 'tyreWear' && f.ref === 'tyrewearsystems'));
}
// ---- the Fuel system (1.76.0): cards, and nothing that is stored changed ----
{ // Fuel keeps physical use fixed.
  const fuf = schema.fuelrules.fields, fk = (k: string) => ({ ...fuf.find((f: FormSchemaField) => f.key === k), id: k });
  ok('the fuel system has three physical measurements and live fuel maths in a stable order', fuf.map((f: FormSchemaField) => f.key).join() === 'name,tank,perLap,rate,fuelMath,empty' && fk('tank').default === 120 && fk('perLap').default === 2 && fk('rate').default === 10);
  ok('the fuel choice uses cards for the empty tank; the fuel maths is transient, and all measurements have clear units', fuf.filter((f: FormSchemaField) => f.ui).map((f: FormSchemaField) => f.ui + ':' + f.key).join() === 'cards:empty' && fk('fuelMath').transient === true && fk('fuelMath').full === true && fk('empty').options.length === 3 && Object.keys(fk('empty').icons).join() === 'retire,stop,warn' && fk('empty').options[2][2] === 'A penalty system can add points for it.' && fk('tank').suffix === 'litres' && fk('perLap').suffix === 'litres per lap' && fk('rate').suffix === 'litres per second');
  ok('2.4.0 ...the rail has live Tank and pit, then Empty tank; the Used by box still asks race setups which Fuel System they chose', schema.fuelrules.rail.map((r: SF.SchemaRailDef) => r.id).join() === 'basics,empty' && schema.fuelrules.rail.every((r: SF.SchemaRailDef) => r.groups.length === 1 && r.groups[0] === r.id) && schema.fuelrules.rail[0].live === true && schema.fuelrules.rail[0].cols === 3 && schema.fuelrules.used.entity === 'racesetups' && schema.fuelrules.used.key === 'fuelRules' && schema.racesetups.fields.some((f: FormSchemaField) => f.key === 'fuelRules' && f.ref === 'fuelrules'));
  ok('...every card has a line or a picture, and every picture is one of the icons', F.has(fk('empty').ui) && Object.values(fk('empty').icons).every(n => Icons.has(n)));
}
// ---- after a change the buttons show what the form holds ----
{ const mkb = (extra: Record<string, string>) => { const cls = new Set(), attr = {}; return { dataset: extra, classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)), has: (c: string) => cls.has(c) }, setAttribute: (k: string, v: string) => { (attr as Record<string, string>)[k] = v; }, attr, cls }; };
  const raceBtns = [mkb({ val: 'laps' }), mkb({ val: 'time' }), mkb({ val: 'distance' })], sw = [mkb({ on: 'yes' })];
  const root = { querySelectorAll: (sel: string) => (sel === '[data-pick="raceBy"]' ? raceBtns : sel === '[data-pick="dropWorst"]' ? sw : []) };
  F.sync(root, one('raceBy'), 'time');
  ok('a row of buttons shows the chosen one as on, and the others as off', raceBtns.map(b => b.cls.has('on')).join() === 'false,true,false' && raceBtns.map(b => (b.attr as Record<string, string>)['aria-pressed']).join() === 'false,true,false');
  F.sync(root, one('dropWorst'), 'yes'); const a = sw[0].cls.has('on'); F.sync(root, one('dropWorst'), 'no');
  ok('a switch is on when the form holds its On value', a === true && sw[0].cls.has('on') === false && (sw[0].attr as Record<string, string>)['aria-checked'] === 'false');
  // (2.4.0: the card follows the answers: heats is the Heats card, one race the Race card)
  const kb = ['practice', 'race', 'heats', 'solo'].map(kind => mkb({ kind }));
  const kroot = { querySelectorAll: (sel: string) => (sel === '[data-kind]' ? kb : []) };
  F.syncKind(kroot, { kind: 'race', format: 'heats' });
  ok('the picker shows the card: a race in heats is the Heats card', kb.map(b => b.cls.has('on')).join() === 'false,false,true,false');
  F.syncKind(kroot, { kind: 'race', format: 'one' });
  ok('...one race is the Race card', kb.map(b => b.cls.has('on')).join() === 'false,true,false,false');
  F.syncKind(kroot, { kind: 'practice', format: '' });
  ok('...also for a practice', kb.map(b => b.cls.has('on')).join() === 'true,false,false,false');
  ok('...and a form that has nothing to draw on (no element, or one without a list of buttons) is no problem', (() => { try { F.sync(null, one('raceBy'), 'time'); F.sync({}, one('raceBy'), 'time'); F.syncKind({}, { kind: 'race' }); return true; } catch (x) { return false; } })());
}
if (fails) { console.log(fails + ' FORM CONTROL TESTS FAILED'); process.exit(1); } else console.log('ALL FORM CONTROL TESTS PASSED');
