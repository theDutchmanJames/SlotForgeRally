// window.api, the bridge between the page and the main process (preload.js), typed by hand where it matters most; every other method comes loosely
// typed from api-generated.d.ts (made from preload.js). docs/typescript-plan.md, phase 1. A phone or a second screen gets a smaller api from
// renderer/webapi.js (api.web is true there): it can read the live race, never write.
declare namespace SF {
  /** the methods typed here; the rest of ApiGenerated stays as it is */
  type ApiTyped =
    | 'list'
    | 'getRecord'
    | 'add'
    | 'update'
    | 'remove'
    | 'saveSession'
    | 'removeSession'
    | 'cataloguePicture'
    | 'shareSave'
    | 'writeEpoch'
    | 'getSettings'
    | 'setSettings'
    | 'liveCommand'
    | 'liveFullscreen'
    | 'screensApply'
    | 'screensNetwork'
    | 'rallyLive'
    | 'rallyOpen'
    | 'onRallyFlush'
    | 'editorRead';

  interface Api extends Omit<ApiGenerated, ApiTyped | keyof RallyApi>, RallyApi {
    /** a command for the live race: the computer sends it and gets no answer; a phone's api (renderer/webapi.js) resolves true, or false when it was not sent */
    liveCommand(c: unknown): Promise<boolean> | void;
    /** full screen for the live race: on true or false, or without it the other way round (live:fullscreen in main.ts); resolves to whether it is full screen */
    liveFullscreen(on?: boolean): Promise<boolean>;
    // (the main window only: a phone's api has none of these)
    screensApply?(set: { screens: LiveScreen[]; paused: boolean }): Promise<LiveScreensState>;
    screensNetwork?(): Promise<any>; // any: wire data (main.ts netStatus with the devices that follow)
    rallyLive?(m: RallyMessage): void;
    rallyOpen?(m: RallyOpen | null): void;
    onRallyFlush?(f: () => Promise<string>): void;
    /** a page of a list for an editor ('track', 'sample', ...); value is what that kind needs, if anything (db:editor-read) */
    editorRead?(kind: string, entity: string, value?: unknown): Promise<any>; // any: wire data (a page of a list, a record or a sample, by kind)
    /** true on a phone or a second screen (renderer/webapi.js): only the live race can be read there */
    web?: boolean;
    // (a phone or a second screen only, renderer/webapi.js: check api.web first)
    /** the settings this device chose itself */
    ownSettings?(): Settings;
    /** the link to the timing computer, and its changes (the function given back stops them) */
    liveLink?(): { connected: boolean; since: number };
    liveReconnect?(): boolean;
    onLiveLink?(f: (link: { connected: boolean; since: number }) => void): () => boolean;
    directorInfo?(): Promise<any>; // any: wire data (server.ts /api/director)
    directorAuthed?(): boolean;
    startPage?(): string;
    /** resolves true once a scanned pairing code logged this device in (false: none was scanned, or it failed: pairError) */
    pairing?(): Promise<boolean>;
    pairError?(): string;
    directorLogin?(password: string): Promise<void>;
    /** the rally pages: which are switched on, and whether the playlists stand still (null before the timing computer answered) */
    rallyInfo?(): { pages: LivePages | null; paused: boolean };
    onRallyInfo?(f: () => void): () => boolean;
    /** tells the timing computer which page this device is on; a browser screen also what it shows */
    rallyHere?(view: LiveViewer['view'], of?: string, shown?: LiveShown): void;
    /** the settings of a browser screen */
    screenOf?(id: string): Promise<any>; // any: wire data (server.ts /api/screen)
    /** a command of a Director page of the rally, and the answer of the timing computer */
    rallyCommand?(c: RallyPhoneCommand): Promise<LiveAnswer>;
    /** the service card of the car this phone follows */
    rallyCard?(car: string, loop: number, card: RallyServiceCard): Promise<LiveAnswer>;
    /** every record of a kind ('slotcars', 'drivers', 'sessions', ...) */
    list<E extends Entity>(entity: E): Promise<Records[E][]>;
    /** one record, or null when there is none with that id (a phone has no getRecord: check for it) */
    getRecord?<E extends Entity>(entity: E, id: string): Promise<Records[E] | null>;
    /** adds a record; the database gives it its id */
    add<E extends Entity>(entity: E, item: Partial<Records[E]>): Promise<Records[E]>;
    /** changes some fields of a record (the id stays) */
    update<E extends Entity>(entity: E, id: string, patch: Partial<Records[E]>): Promise<unknown>;
    /** removes a record (and what depends on it, record-cascades.js) */
    remove(entity: Entity, id: string): Promise<unknown>;
    /** saves the results of a session with its laps; gives the id of the session */
    saveSession(session: NewSession, laps: NewLap[]): Promise<string>;
    removeSession(id: string): Promise<unknown>;
    /** the picture of a record of the catalogue (a slotcar's photo), as a data: URL, read with the revision of its list; null when it has none (not on a phone) */
    cataloguePicture?(entity: Entity, id: string, revision: unknown): Promise<string | null>;
    /** saves a text where the user chooses (a web page, a CSV file, a text or a calendar) */
    shareSave(
      text: string,
      name: string,
      kind: 'html' | 'csv' | 'txt' | 'ics' | 'json' | 'sfstage'
    ): Promise<{ saved: boolean; path?: string }>;
    /** counts the writes of this window: a page that read data keeps it while this number is the same (not on a phone) */
    writeEpoch?(): number;
    /** the settings of the app (SF.Settings, types/shared/settings.d.ts) */
    getSettings(): Promise<Settings>;
    /** changes some settings; gives all of them */
    setSettings(patch: Partial<Settings>): Promise<Settings>;
  }
}
/** window.api (preload.js), or on a phone the one of renderer/webapi.js */
declare var api: SF.Api;
