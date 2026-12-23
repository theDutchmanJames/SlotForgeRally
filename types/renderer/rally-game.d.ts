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

  // ---- for the phones (RallyFrame.phone, renderer/phonecard.ts) ----
  /** what a phone sent for a stop. waiting: for the desk · desk: the desk chose itself · late: the car was called before the desk accepted it */
  interface RallyPhoneAsk {
    state: 'waiting' | 'accepted' | 'refused' | 'desk' | 'late';
    card: RallyServiceCard;
  }
  interface RallyPhoneStop {
    /** without who gave a card, and when */
    stop: RallyGameStop;
    /** the litres the rulebook advises */
    advice: number;
    /** where the damage of a part came from */
    causes: Partial<Record<RallyPart, string>>;
    ask: RallyPhoneAsk | null;
  }
  interface RallyFramePhone {
    rules: Pick<RallyCfg['game'], 'service' | 'tyres' | 'fuel' | 'damage'> & { weather: Pick<RallyCfg['game']['weather'], 'mode'> };
    /** a card counts without the desk */
    atOnce: boolean;
    /** by entry id */
    cars: Record<string, RallyPhoneStop>;
  }
  /** a run of a car for its phone (RallyFrame.effects, phonerun.ts): effects and penalties, each with why */
  interface RallyPhoneRunLine {
    label: string;
    hint: string;
    us: number;
    /** false: of a Show only system, it is in no time */
    counted: boolean;
  }
  interface RallyPhoneRun {
    stage: number;
    measuredUs: number | null;
    lines: RallyPhoneRunLine[];
  }
  /** a service card from a phone that waits for the desk (RallyFrame.asks) */
  interface RallyFrameAsk {
    entryId: string;
    loop: number;
    /** when it was sent: a newer card of the same car is another one */
    wall: number;
    /** 'new Gravel soft, 18 L, repairs: suspension' */
    text: string;
    /** '13:00 of 30:00 · 2 min late'; '' without a budget */
    time: string;
  }
  /** a card on its way from a phone to the main window, after the server checked it */
  interface RallyPhoneCard {
    entryId: string;
    loop: number;
    card: RallyServiceCard;
    /** 'iPhone · Safari' */
    device: string;
  }

  // ---- for the screens (RallyFrame.game) ----
  interface RallyFrameWeather {
    slot: number;
    state: RallyWeatherState;
    fog: boolean;
    text: string;
    forecast: boolean;
    /** what it adds to every run there, % (on top of the tyres) */
    pct: number;
    /** the compounds on this stage in this weather, the best one first; [] with the tyres off */
    tyres: { name: string; pct: number }[];
  }
  interface RallyFrameGameCar {
    /** the stage it drives now or next; null: it has driven them all */
    next: number | null;
    fuel: {
      l: number;
      /** in the tank when it left service (or started) */
      atL: number;
      /** what the last stage took */
      used: { stage: number; l: number } | null;
      /** what the next stage takes, and all stages up to the next service */
      needL: number;
      loopL: number;
      weightPct: number;
      dry: boolean;
    } | null;
    tyres: { name: string; wear: number; fresh: boolean; spare: boolean; worn: boolean; pct: number; wornPct: number; on: string } | null;
    /** a puncture on its last run */
    puncture: { stage: number; us: number; measuredUs: number | null; otherUs: number; totalUs: number | null; counted: boolean; lap: number | null; lane: number | null; spare: boolean } | null; // prettier-ignore
    damage: { parts: { part: RallyPart; name: string; level: number; repaired: boolean; from: string }[]; pct: number; out: 'loop' | 'event' | null; stage: number | null } | null; // prettier-ignore
    /** its service: the one that is open or was the last; null: none yet */
    service: { loop: number; open: boolean; chosen: boolean; tyres: string; newSet: boolean; fuelL: number; repairs: { name: string; level: number }[]; min: { tyres: number; fuel: number; repairs: number }; minutes: number; lateMin: number; penaltySec: number } | null; // prettier-ignore
  }
  interface RallyFrameGame {
    modes: Record<RallyGameSystem, RallySystemMode>;
    seed: number;
    random: boolean;
    equalDraw: boolean;
    budgetMin: number;
    /** running out of fuel gives … */
    dry: 'maxTime' | 'dnf' | 'penalty';
    drySec: number;
    /** a part that is broken for good: … */
    heavy: 'retire' | 'rally2';
    weatherBy: 'hand' | 'seeded';
    /** by entry id */
    cars: Record<string, RallyFrameGameCar>;
    /** per stage, slot 1…n; [] with the weather off */
    weather: { stage: number; slots: RallyFrameWeather[] }[];
  }
}
