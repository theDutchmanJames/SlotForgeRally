// What the screens know of the rally game systems (renderer/rallygame.ts): the service stops of every car with where they stand, and the conditions.
declare namespace SF {
  type RallyGameSystem = 'service' | 'fuel' | 'tyres' | 'damage' | 'weather';
  /** what the game screens are read from: the hall, a scene of it, or a stored event */
  interface RallyGameInput {
    event: RallyEvent;
    cfg: RallyCfg;
    results: readonly RallyResult[];
    /** a car is on this stage now, or has an attempt there */
    called?: (entryId: string, stage: number) => boolean;
  }
  /** the weather a car meets on a stage; `forecast`: that slot has not begun, so it may turn out different */
  interface RallyGameWeather extends RallyWeather {
    forecast: boolean;
    text: string;
  }
  interface RallyGameNext {
    stage: number;
    slot: number;
    weather: RallyGameWeather | null;
    /** litres this stage uses */
    needL: number;
  }
  /** One stop of a car: loop 0 is what it starts the rally with, loop n the service after loop n. */
  interface RallyGameStop {
    entryId: string;
    loop: number;
    /** the stages it is for */
    next: RallyGameNext[];
    /** waiting: still driving the loop before it · open: it can be chosen · closed: called on a stage after it · out: the car is out of the rally */
    state: 'waiting' | 'open' | 'closed' | 'out';
    /** what was chosen for it; null: nobody has */
    own: RallyServiceCard | null;
    /** the stop as it counts now: the own card, or the automatic service */
    stop: RallyServiceStop;
  }
  /** a group between two loops */
  interface RallyGamePark {
    /** null: a rally without groups */
    group: string | null;
    loop: number;
    stops: RallyGameStop[];
    open: number;
    /** open, and nobody has chosen yet */
    todo: number;
  }
}
