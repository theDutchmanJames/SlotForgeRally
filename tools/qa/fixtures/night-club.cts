'use strict';
// The made-up club of the rally night (rally-night-electron.cts): its hall, its drivers and their cars, as a person types them in the setup guide.
const STAGES = [
  { name: 'Forest Loop', type: 'lapLoop', surface: 'gravel', lengthM: 13.4, laps: 3 },
  { name: 'Quarry Climb', type: 'pointToPoint', surface: 'tarmac', lengthM: 9.8, splits: 2 },
  { name: 'Twin Ridge', type: 'crossover', surface: 'mixed', lengthM: 11.2, laps: 2 },
  { name: 'Snow Pass', type: 'lapLoop', surface: 'snow', lengthM: 8.9, laps: 4, start: 'flying' },
  { name: 'Harbour Sprint', type: 'pointToPoint', surface: 'tarmac', lengthM: 7.6, splits: 1 }
];
// driver, car, class, first rallied, rear axle (mm)
const LIST: [string, string, string, number, number, string?][] = [
  ['Jeroen Bakker', 'Ford Escort Mk2', 'Classic', 1975, 57.4],
  ['Jeroen Bakker', 'Audi Quattro A2', '80s & 90s', 1983, 59.2],
  ['Pieter Jansen', 'Subaru Impreza WRC', 'Modern', 2001, 61],
  ['Pieter Jansen', 'Lancia Fulvia HF', 'Classic', 1969, 55.8],
  ['Bram Mulder', 'Citroën C4 WRC', 'Modern', 2007, 61.4],
  ['Bram Mulder', 'Alpine A110', 'Classic', 1971, 56.1],
  ['Lotte Visser', 'Lancia 037', '80s & 90s', 1982, 59.6],
  ['Tom Hendriks', 'Toyota Celica GT-Four', '80s & 90s', 1988, 59],
  ['Eva de Boer', 'Lancia Stratos', 'Classic', 1974, 57.9],
  ['Iris Smit', 'Mitsubishi Lancer Evo VI', '80s & 90s', 1999, 59.8],
  ['Kees Dekker', 'Ford Focus RS WRC', 'Modern', 2003, 61.2],
  ['Sanne de Vries', 'Peugeot 205 T16', '80s & 90s', 1984, 59.1],
  ['Sanne de Vries', 'Peugeot 206 WRC', 'Modern', 2000, 61.1],
  ['Mila Bos', 'Mini Cooper S', 'Classic', 1964, 54, 'rtr'],
  ['Daan Vos', 'Ford Sierra Cosworth', '80s & 90s', 1987, 59.4],
  ['Noor Peters', 'Škoda Fabia WRC', 'Modern', 2003, 61.3, 'rtr'],
  ['Ruben Meijer', 'Datsun 240Z', 'Classic', 1971, 57],
  ['Fleur Kok', 'Mini Cooper S', 'Classic', 1964, 54, 'shared'],
  ['Sem Willems', 'Lancia Delta Integrale', '80s & 90s', 1988, 59.5],
  ['Julia de Graaf', 'Volkswagen Polo R WRC', 'Modern', 2013, 61.5, 'rtr'],
  ['Tom Hendriks', 'Ford Fiesta WRC', 'Modern', 2011, 61.6],
  ['Iris Smit', 'BMW 2002 ti', 'Classic', 1969, 56.7]
];
const CARS = LIST.map(([driver, car, cls, year, axle, more]) => ({ driver, car, cls, year, axle, rtr: more === 'rtr', shared: more === 'shared' }));
const DRIVERS = [...new Set(LIST.map(x => x[0]))],
  JUNIORS = ['Mila Bos', 'Fleur Kok'];
// the points of a round from before the app; who does not come, whose car fails scrutineering and is repaired, and whose fails and may start all the same
const OPENING: [string, number][] = [
    ['Lotte Visser', 25],
    ['Pieter Jansen', 18],
    ['Kees Dekker', 15],
    ['Jeroen Bakker', 12]
  ],
  NO_SHOW = 'Ruben Meijer',
  REPAIRED = 'Eva de Boer',
  LET_START = 'Lotte Visser';
module.exports = { STAGES, CARS, DRIVERS, JUNIORS, OPENING, NO_SHOW, REPAIRED, LET_START };
