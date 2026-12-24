# Widgets, pages and tools of a plugin: Display API 2

A code plugin ([runtime](PLUGIN-RUNTIME.md)) can add widgets, pages and tools to a rally. They show things. They change no time, no rule and no device: rules have [an API of their own](PLUGIN-RULES.md).

Display API 1 was made for a lap race. The app refuses such a package when you install it, and so it refuses a plugin for SlotForge Timing. One that an earlier version of the app installed stays in the list with the reason: it cannot start, and you can remove it.

## For users

1. Install the `.slotforge-plugin` in **App Settings → Plugins**, then review it and start it.
2. In **Customization → Layout Editor → Plugins**, add **Plugin widget (of a stage)** or **Plugin widget (event)**. Choose the plugin's widget under **Content** and set its inputs. Colours, fonts, borders and sizing work as for every widget. A stage widget follows its **Stage** choice: this screen's stage, a fixed stage, or the active stage.
3. Pages and tools are in **Customization → Plugin Pages & Tools**. A tool runs only when you press **Run tool**, and not while a rally is open.

Plugin widgets also show in live windows, in playlists and on browser screens. Only the main window asks the plugin; the other screens get what it answered. Phones never get a plugin widget.

The Layout Editor shows the sample rally. A page shows the open rally, or says that it uses the sample. When a plugin is stopped or missing, its widget says so; the layout keeps its settings. A layout or a content pack never holds the code of a plugin.

## Manifest and module

```js
display: {
  api: 2,
  widgets: [{
    id: 'target', label: 'Target time', scope: 'stage', // or 'rally'
    settings: [{ id: 'sec_per_m', label: 'Target (seconds per metre)', type: 'number', min: 0.1, max: 60, default: 2 }]
  }],
  pages: [{ id: 'even', label: 'Stage times' }],
  tools: [{ id: 'duration', label: 'Duration calculator', settings: [] }]
}
```

Up to 12 of each kind, with up to 12 settings each: `text`, `number` (`min` and `max` needed), `boolean`, `select` (`choices` needed). Every setting has a `default`. IDs are lowercase letters, digits, `_` and `-`, and start with a letter. Keep an ID between versions: layouts refer to it.

```js
exports.widgets = {
  target(context, { snapshot, stage, settings }) {
    const s = snapshot.stages.find(x => x.stage === stage);
    return {
      kind: 'row', children: [
        { kind: 'metric', label: 'Time', text: ((s.clock.ms || 0) / 1000).toFixed(2) },
        { kind: 'metric', label: 'Target', text: (s.lengthM * settings.sec_per_m).toFixed(2), tone: 'green' }
      ]
    };
  }
};
exports.pages = { even: (context, { snapshot, settings }) => ({ kind: 'text', text: snapshot.event.name }) };
exports.tools = { duration: async (context, { settings }) => ({ kind: 'metric', label: 'Takes', text: '70 minutes' }) };
```

`stage` is the number of the stage a stage widget is drawn for; it is `null` for a rally widget, a page and a tool. A widget or page function must be fast and safe to repeat; it may return a promise. A tool gets `snapshot: null`. Keep heavy work off the event loop.

## The snapshot

Plain, read-only data of this moment. Every time ends in `ms` or `Ms` and is in milliseconds; `…At` and `now` are the wall clock (ms since 1970). `null` means there is none: do not show it as 0. The full list, with its limits, is `SHAPE` in `renderer/rallyplugins.ts`.

| Part | What is in it |
| --- | --- |
| `api`, `preview`, `now` | 2; whether it is sample data; the time of the hall |
| `event` | `name`, `date`, `state`, `provisional`, `stagesDone`, `stages`, `runsDone`, `runs`, `endAt`, `powerStage`, `simulated`, `decimals` |
| `slot` | `n`, `of`, `startAt`, `endAt`, `leftMs`, `moves` (`group`, `stage`); `null` without rotation |
| `groups` | `id`, `cars`, `slots` (`slot`, `stage`, `state`: done, now, next or later, `startAt`) |
| `classes` | `id`, `name`, `colour`, `cars` |
| `cars` | `id`, `no`, `driver`, `car`, `class`, `group`, `junior`. Everything else names a car by its `id` |
| `stages` | see below |
| `standings` | `overall`, `classes` (by class id) and `groups` (by group), as rows: `car`, `label`, `pos`, `classPos`, `group`, `totalMs`, `gapMs`, `toFrontMs`, `done`, `progress` |

A stage has `stage` (its number), `name`, `type`, `surface`, `colour`, `laps`, `splits`, `lengthM`, `maxMs`, and:

- `desk`: `Idle`, `CarCalled`, `Practice`, `Ready`, `Countdown`, `JumpStart`, `Running`, `Finished`, `MaxTime`, `DNF`, `Void` or `Closed`; `held`; `group`; `lateMin`; `car`: the car that is there.
- `countdown`: `running`, `reds`, `lit`, `green`, `jump`.
- `clock`: `running`, `ms`; `lap`; `points`: every split, lap and the finish of this run, with `ms`, `lapMs` and `gapMs` to the best; `provisional`: the place and gap at the last point.
- `result`: of the car that is there; `last`: the last result of the stage. A result has `ms` (as it counts), `measuredMs`, `status`, `pos`, `classPos`, `gapMs`, `overall`, `penalties` and `effects` (`label`, `ms`), and yes or no for `manual`, `rerun`, `stageBest`, `classBest`, `record`, `personalBest`.
- `lanes`: both lanes of a stage for **two cars at once**, else an empty list. Each has `lane` (1 or 2) and its own `desk`, `held`, `group`, `lateMin`, `car`, `countdown`, `clock`, `lap`, `points`, `provisional` and `result`; a lane without a car has `car: null`. The same fields of the stage itself are then those of its busiest lane, so a plugin that knows one car keeps working. To show both cars: `const cars = (s.lanes || []).filter(l => l.car); const show = cars.length > 1 ? cars : [s];`
- `next`, `order`; `runsDone`, `runs`; `best`; `record`; `results`: every result, with `splitsMs`.

**What a plugin never gets:** photos and logos, marshal notes, the reasons a Director typed, what the Database holds of a driver beyond the name on the start list, phone cards, settings and passwords. The main process checks each snapshot against the same list and stops one that holds anything else. A plugin is still a program with your access to the computer: this limits what the app hands over, not what a bad program could look for.

## What a plugin sends back

| Kind | Fields |
| --- | --- |
| `text` | `text`, optional `label` |
| `metric` | `text`, optional `label`: a large value |
| `bar` | `value`, `min` (0), `max` (100), optional `label` |
| `line` | `points` (2 to 120 numbers), optional `label` |
| `row`, `column` | `children` (1 to 16 blocks) |

Each may have a `tone`: `normal`, `muted`, `green`, `amber`, `red`, `blue`, `purple`. At most 64 blocks, 6 deep, 500 characters a text and 16 KB in all. The app draws the blocks and escapes every text. HTML, CSS, addresses and scripts are not accepted.

## Speed and failures

- The app asks at most twice a second, so a clock in a plugin widget moves twice a second. The stage clocks of the app itself do not wait for a plugin.
- At most 32 different plugin widgets at a time. The same widget with the same inputs on the same stage is asked once. On a screen that follows the active stage, a widget counts once for every stage.
- After two seconds without an answer the widgets of that plugin show an error until it is restarted. Timing goes on.
- Browser screens get only the plugin widgets of their own layouts.

## Example and checks

`tools/fixtures/rally-display-plugin.cjs` is a complete example: a target time for a stage (for each car when two are on it), the first three of the rally, a page and a tool. `node tools/node-ts.cts tools/plugin-examples.cts <folder>` writes it, and the example of a rule plugin, as files you can install.

`node tools/run-tests.cts plugin` runs the tests. `node tools/node-ts.cts --electron tools/qa/plugin-display-electron.cts` checks the Layout Editor, a live window, a playlist, a browser screen and the plugin pages.
