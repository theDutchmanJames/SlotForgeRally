// The timing devices this app has, registered once when the window starts: the Rally boards (rallyboard.ts), the Trackmate and the DS boxes (their connections are kept by hardwareui.ts and
// dsui.ts), the virtual hall and the keyboard. Until an event is open the stages are
// the ones of the Database.
const HallDevices = (() => {
  const settings = (): SF.Settings => (typeof state !== 'undefined' && state.settings) || {};
  const save = async (patch: Partial<SF.Settings>) => {
    state.settings = await api.setSettings(patch);
  };
  // the port of a connection in a few letters: the name the person picked it by, else its USB numbers
  const portOf = (info: { portName?: unknown; virtual?: unknown; usbVendorId?: number; usbProductId?: number } | null | undefined) => {
    if (!info) return '';
    if (info.virtual) return 'virtual';
    const com = /\b(COM\d+|tty\S+|cu\.\S+)/.exec(String(info.portName || ''));
    if (com) return com[1];
    return info.usbVendorId !== undefined ? 'USB ' + HwDetect.idOf({ usbVendorId: info.usbVendorId, usbProductId: info.usbProductId }) : '';
  };
  const keyboard = KeyboardDevice.create({ settings }),
    virtual = VirtualHall.create({ wanted: () => Object.values(settings().stageSources || {}).some(s => s.device === VirtualHall.ID) });

  // (first: at the start they only listen, so the port of a board is never taken for a box on the same USB chip)
  const boards = RallyBoard.create({ settings, save, stages: () => StageSources.stages() });
  boards.kind.renderPage = (box, id) => RallyBoardPage.show(box, id);
  boards.onMessage((id, m) => RallyBoardPage.onMessage(id, m));
  Devices.register(boards.kind);
  Devices.register(
    LapBoxes.trackmate({
      link: Trackmate.link,
      settings,
      laneMap: Trackmate.laneMap,
      async setLanes(n) {
        await save({ tmLanes: n });
        if (hw.open && hw.kind === 'serial') await tmSetup();
      },
      actions: {
        port: () => (hw.open ? portOf(hw.info) : ''),
        connect: () => (hw.dev && !hw.open ? tmOpen(hw.kind === 'serial') : tmAutoConnect(true)),
        close: () => tmClose(),
        autoConnect: () => tmAutoConnect(),
        usePort: async (port, o) => {
          const ok = await tmUsePort(port);
          if (ok && o?.name) hw.info = { ...hw.info, portName: o.name };
          return ok;
        },
        useVirtual: () => tmUseVirtual()
      }
    })
  );
  Devices.register(
    LapBoxes.ds({
      link: DsTiming.link,
      settings,
      lanes: DsTiming.lanes,
      typeName: Hardware.dsTypeName,
      baud: () => dscSavedCfg().baud,
      received: () => (dsc.open ? dsc.bytes : 0),
      actions: {
        port: () => (dsc.open ? portOf(dsc.info) : ''),
        connect: () => (dsc.dev && !dsc.open ? dscOpen() : dscAutoConnect()),
        close: () => dscClose(),
        autoConnect: () => dscAutoConnect(),
        usePort: async (port, o) => {
          if (o?.model) await save({ dsType: o.model });
          const ok = await dscUsePort(port);
          if (ok && o?.name) dsc.info = { ...dsc.info, portName: o.name };
          return ok;
        },
        useVirtual: async () => {
          if (!DsTiming.supported(dscType())) await save({ dsType: 'ds200' });
          return dscUseVirtual();
        }
      }
    })
  );
  Devices.register(virtual.kind);
  Devices.register(keyboard.kind);

  // the stages of the Database: until an event is open, and again when it is closed
  const database: SF.StageProvider = {
    list: async () => (typeof api !== 'undefined' && api.list ? StageSources.fromRecords((await api.list('tracks')) || []) : [])
  };
  StageSources.setProvider(database);
  return { boards, keyboard, virtual, database, portOf };
})();
