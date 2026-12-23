# Rule plugins for a rally: Rules API 2

A rule plugin can add seconds or a bonus to a stage time, turn a result into max time or DNF, and give extra points. It is off until somebody chooses it in a rulebook.

A plugin with Rules API 1 was made for a lap race: it is refused when you install it. One that an earlier version of the app installed stays in the list with the reason: it cannot start, and you can remove it.

## For users

1. Install the plugin in **App Settings → Plugins**, check its settings and start it.
2. Open **Rally Setup → Rulebooks**, choose a rulebook, and set **Stage rules from a plugin** (group Penalties) or **Points from a plugin** (group Championship). For points, use the rulebook of the championship.
3. A rally that uses this rulebook works with these rules from then on. The plugin may be stopped or removed.

What you see of it:

- Every run shows each rule that applied as a line under its penalties, with the reason and the name of the plugin. So do the time card, the CSV files and the results book. The measured time never changes.
- The Director takes one line off in the run review, under **Time penalty**, with a reason. **Undo last** in the audit trail puts it back.
- Points that the Director gives by hand are not of a plugin. They stand in the championship with the mark **DIR**.
- Points of a plugin are marked **PL** under **Results → Championship**, with a list below the table. **Take off…** and **Let them count…** both ask for a reason and go into the audit trail.
- The final check has the line **Rules from a plugin**. When the plugin is not on this computer any more, it says so; the results stay as they are.
- A newer version of the plugin changes nothing by itself. The rulebook offers **Take the rules of …**.

## How it works

The app calls `rules(context)` **once**, when the plugin is chosen, and waits two seconds at most. The plugin returns a plan: data, no code. The app checks the plan and keeps it in the rulebook with the name, version and fingerprint of the plugin. Its settings are not kept there, because they may hold a password; use them to make the plan.

From then on the rally engine works the formulas out itself. So:

- a slow, wrong or crashed plugin can only fail at the moment you choose it, and never holds up a stage or loses a time;
- the same run gives the same result, also after a recalculation, on another computer, or years later;
- a rally that has started keeps the rules it started with.

## Manifest and module

```js
rules: { api: 2, label: 'Club rally rules', description: 'What it does' }
```

```js
exports.rules = context => ({
  stage: [
    { id: 'handicap', reason: 'Class handicap', when: { class: 'Classic' },
      timeMs: { op: 'mul', args: [{ var: 'measuredMs' }, -0.02] } },
    { id: 'limit', reason: 'Too many penalty seconds',
      when: { op: 'gt', args: [{ var: 'penaltyMs' }, 20000] }, status: 'maxTime' }
  ],
  points: [
    { id: 'clean', reason: 'No penalties all rally',
      when: { op: 'eq', args: [{ var: 'penaltyMs' }, 0] }, points: 1 }
  ]
});
```

- `stage`: up to 16 rules. Each has an `id`, a `reason` (what people read, at most 80 characters), and either `timeMs` (above 0: a penalty, below 0: a bonus) or `status`: `'maxTime'` or `'dnf'`. `when` is optional; the rule applies when it is not 0.
- `points`: up to 8 rules, with `points` (above or below 0).
- An `id` starts with a lowercase letter; letters, digits, `_` and `-`, at most 40. Keep it between versions.

## Formulas

A formula is a number, `{ var: 'name' }`, `{ class: 'name or id' }` or `{ group: 'A' }` (1 when the car is in it, else 0), or `{ op: 'name', args: […] }`. At most 8 deep and 96 parts. Dividing by 0 gives 0.

| Operator | Arguments |
| --- | --- |
| `add`, `sub`, `mul`, `div`, `min`, `max` | 2 |
| `lt`, `le`, `gt`, `ge`, `eq`, `and`, `or` | 2; the answer is 1 or 0 |
| `not`, `abs`, `floor`, `ceil`, `round` | 1 |
| `if` | 3: the condition, then, else |
| `lap`, `split` | 1: the time in ms of that lap, or from the start to that split; the first is 1; 0 when there is none |

Values of a run. Times are in milliseconds, yes or no is 1 or 0, and what is not there is 0.

| Value | Meaning |
| --- | --- |
| `stage` | the number of the stage |
| `stageMs` | the stage time as it counts without the plugin |
| `measuredMs`, `maxMs` | the measured time, and the max time of the stage |
| `laps`, `bestLapMs`, `worstLapMs`, `averageLapMs`, `lastLapMs` | the laps that have a time |
| `splits` | how many splits have a time |
| `penalties`, `penaltyMs`, `bonusMs` | the penalties and bonuses that count |
| `gameMs` | what the game systems added, when they are on the clock |
| `isMaxTime`, `byHand`, `isRerun` | the run is a max time, typed by hand, or a second run |

Values for points: `place` (0: not classified), `points` (of the place), `powerPoints`, `stages`, `stagesRun`, `maxTimes`, `penaltyMs`, `totalMs`, `entries` (cars in the table the points come from).

## The order, and the limits

1. The run is timed; corrections, penalties and the game systems count as always.
2. Every stage rule reads that result. A rule never sees what another rule of the plugin did, so their order does not matter.
3. The seconds are added. A bonus never brings a stage time under 0.01 s; one rule gives an hour at most.
4. With a `status`, the seconds of the plugin and the game effects do not count on top of it. `dnf` wins over `maxTime`. What a DNF counts for is a rule of the rulebook.
5. Only a run with a time, or a max time that was driven, is judged. A DNS, a DNF, an excluded car and a missed stage stay as they are.
6. Points are added to those of the place, rounded to two decimals, 1,000 at most per rule. An excluded driver gets none.

## Example and checks

`tools/fixtures/rally-rules-plugin.cjs` is a complete example with a class handicap, a bonus for even laps, a limit on penalty seconds and points for a clean rally. `node tools/node-ts.cts tools/plugin-examples.cts <folder>` writes it as a file you can install.

The engine part is `renderer/rally/ruling.ts`. `node tools/run-tests.cts plugin ruling` runs the tests: the checks on a plan, seconds and statuses, taking off and undo, the same result again, points, a missing plugin, and slow, wrong and crashed plugins in a real process. `node tools/node-ts.cts --electron tools/qa/plugin-rules-electron.cts` does it in the app.
