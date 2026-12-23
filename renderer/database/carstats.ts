// database: slotcar statistics and the shared car editor
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const CAR_STATS = [
  {
    key: '_mileage',
    label: 'Mileage',
    hint: 'The distance this car has driven, worked out as the Car Mileage card on Home does: every lap that counts, times the length of its lane. The laps of rallies and practice count too, with the length of the stage. Laps on a stage without a length are left out.'
  },
  {
    key: '_mileageSince',
    label: 'Mileage Since Last Service',
    hint: 'The same distance, counted from the day of the last Reset (all of it until the car is serviced for the first time).'
  },
  { key: '_lastDriven', label: 'Last Driven', hint: 'The day of the last lap saved with this car (Never until it has driven).' },
  {
    key: '_sessions',
    label: 'Sessions Driven',
    hint: 'The rallies and the practice sessions this car has laps in.'
  },
  {
    key: '_rallies',
    label: 'Rallies',
    hint: 'The rallies of the club this car had a run in. These figures and the ones below are those of Database > Statistics: without practice and without imaginary cars.'
  },
  {
    key: '_runs',
    label: 'Stage Runs',
    hint: 'The runs in those rallies that were accepted, a max time and a run that was not finished too.'
  },
  { key: '_wins', label: 'Rally Wins', hint: 'The rallies this car won overall. A win counts when the result of the rally is final.' },
  { key: '_classWins', label: 'Class Wins', hint: 'The rallies this car won in the class it was entered in, when the result is final.' },
  { key: '_stageWins', label: 'Stage Wins', hint: 'The stages where this car was the fastest of all, in rallies with a final result.' },
  { key: '_deslots', label: 'Deslots', hint: 'The notes “Deslot” that the marshal or the Director made with a run of this car in a rally.' }
].map(f => ({ ...f, id: f.key, group: 'stats', type: 'carstat', custom: false }));
const CAR_TRACKS = {
  key: '_byTrack',
  id: '_byTrack',
  group: 'stats',
  label: 'Best Time per Stage',
  type: 'cartracks',
  custom: false,
  hint: 'The runs of this car on each stage in rallies, with the best and the average time on the length the stage has now.'
};
// What a car drove (the storage counts laps, metres and days, practice too) and what it did in rallies (the book of the library: the same figures as its
// record card and Statistics)
type CarFigures = {
  driven: Pick<ReturnType<typeof CarStats.details>, 'mileage' | 'mileageSince' | 'lastDriven' | 'sessions'>;
  book: Awaited<ReturnType<typeof LibraryBook.load>>;
  id: string;
};
const carStatTexts = ({ driven: d, book, id }: CarFigures) => {
  const f = book.message ? null : book.figures('carId', id),
    n = (v?: number) => (v === undefined ? '–' : v.toLocaleString('en-US'));
  return {
    _mileage: LapFacts.fmtDist(d.mileage.distance, dUnit()),
    _mileageSince: LapFacts.fmtDist(d.mileageSince.distance, dUnit()),
    _lastDriven: d.lastDriven ? plainDate(d.lastDriven) : 'Never',
    _sessions: String(d.sessions),
    _rallies: n(f?.events),
    _runs: n(f?.runs),
    _wins: n(f?.wins),
    _classWins: n(f?.classWins),
    _stageWins: n(f?.stageWins),
    _deslots: n(f?.deslots)
  };
};
const carTracksHtml = ({ book, id }: CarFigures) =>
  book.message
    ? `<span class="muted">The results could not be read: ${esc(book.message)}</span>`
    : LibraryCards.stagesPlain(book, 'carId', id);
async function loadCarStats(item: NonNullable<Parameters<typeof CarStats.details>[0]>): Promise<CarFigures> {
  const id = String(item.id);
  const [driven, book] = await Promise.all([
    api.carStatistics
      ? api.carStatistics(id)
      : Promise.all([api.list('laps'), api.list('sessions'), api.list('tracks')]).then(([laps, sessions, tracks]) =>
          CarStats.details(item, laps, sessions, tracks)
        ),
    LibraryBook.load()
  ]);
  await book.want({ carId: id });
  return { driven, book, id };
}
// (a car that is not saved yet)
const noCarStats = (): CarFigures => ({
  driven: CarStats.details({}, [], [], []),
  book: LibraryBook.make({ digests: [], records: [] }),
  id: ''
});
// a mark for the list and the cards of the slotcars that need servicing
const rowMark = (e: string, i: Parameters<typeof CarStats.status>[0]) =>
  e === 'slotcars' && CarStats.status(i).due
    ? '<span class="svc-due" title="The laps since the last service have reached the service interval">Service due</span>'
    : '';
