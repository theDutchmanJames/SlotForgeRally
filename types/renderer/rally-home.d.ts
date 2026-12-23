// The shapes of the rally Home (renderer/home/). Global types: SF.HomeNight, SF.HomeSceneData …
declare namespace SF {
  type HomeMode = 'night' | 'none' | 'practice';
  /** what the card says about its rally: running in Hall Control, open when the app stopped, planned, under way but closed, finished */
  type HomeRallyState = 'running' | 'crashed' | 'planned' | 'paused' | 'finished';
  /** a rally that was finished, as the cards count it (homefacts.ts night) */
  interface HomeNight {
    eventId: string;
    name: string;
    date: string;
    stages: { id: string; stage: number; name: string }[];
    cars: number;
    /** the best car of every driver with a place, the winner first */
    rows: { driverId: string; name: string; car: string; classId: string; place: number; totalUs: number; gapUs: number }[];
    classes: { id: string; name: string; driver: string }[];
    /** who won how many stages, the most first */
    stageWins: { name: string; n: number }[];
    junior: string;
    /** the counted time of every driver on every stage (the best car): `${driverId}|${stage id}` */
    times: Record<string, number>;
  }
  interface HomeSeason {
    id: string;
    name: string;
    rounds: number;
    done: number;
    next: { n: number; name: string; date: string; eventId: string | null } | null;
    rows: { driverId: string; name: string; pos: number; total: number; gap: number }[];
  }
  interface HomePractice {
    stageId: string;
    driverId: string;
    carId: string;
    warmup: number;
    runs: number;
    ghost: boolean;
  }
  /** everything the cards and the start card draw from */
  interface HomeData {
    now: number;
    mode: HomeMode;
    state: HomeRallyState | null;
    /** the rally on the card */
    scene: HallScene | null;
    events: RallyEventRow[];
    figures: RallyHomeFigures | null;
    records: RallyRecordRow[];
    bests: RallyBestRow[];
    /** the stages of the Database */
    stages: RallyStage[];
    drivers: Record<string, any>[]; // any: a record of the Database
    cars: Record<string, any>[]; // any: a record of the Database
    nights: HomeNight[];
    season: HomeSeason | null;
    practice: HomePractice | null;
    photo(driverId: string): string;
  }
  /** a line of the Next section, or why a rally cannot start */
  interface HomeCheck {
    level: 'bad' | 'warn' | 'ok' | 'off';
    title: string;
    sub?: string;
    fix?: { go: string; label: string };
  }
}
