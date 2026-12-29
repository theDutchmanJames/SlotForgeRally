// Help article content. HelpView supplies navigation, search and learning examples.
// An article is what a club needs to do something: short, in the words of the buttons. Numbers of the rules come from the Default rulebook and are held to it by
// tests/help.test.ts. Every page has an article (PAGE_LIST in helpview.ts).
const Help = (() => {
  // the articles of the Rally board and its wiring, with drawings (rallywiring.ts)
  const Limits = typeof module !== 'undefined' ? (require!('./stagelimits.js') as typeof StageLimitsLib) : StageLimits;
  const WIRING = (typeof module !== 'undefined' ? (require!('./rallywiring.js') as typeof RallyWiringLib) : RallyWiring).ARTICLES;
  // an article about one system has the colour of that system
  const SYSTEM_TONE = {
    corrections: 'penalty',
    rallygame: 'fuel'
  };

  const WELCOME = `<section class="help-welcome">
    <h3 tabindex="-1">Your first rally, step by step</h3>
    <p class="help-lead">Several stages at once, one car on each. Every stage has its own clock. The lowest total time wins.</p>
    <div class="help-plain"><b>In plain words</b><p>Put your stages, drivers and cars in the app, make a rally, and start it. You can try the whole night with imaginary cars before you connect anything.</p></div>
    <ol class="help-steps">
      <li><div><b>Add your stages</b><small>Database → Stages. A name, how it is driven and its length.</small></div></li>
      <li><div><b>Add drivers and cars</b><small>Database → Drivers and Cars. A driver needs only a name. A car needs a class for the class results.</small></div></li>
      <li><div><b>Make a rally</b><small>Rally Setup → Events → New rally. Five short steps, and you can change everything later.</small></div></li>
      <li><div><b>Check in and start</b><small>Tick who is here, then press Start the rally. Hall Control shows what to do next.</small></div></li>
    </ol>
    <details class="help-more"><summary>Can I try it without timing hardware?</summary><p>Yes. <b>Try the demo rally</b> below opens a made-up rally with imaginary cars. In a rally of your own you can type every time from a stopwatch, or give a stage to the <b>Virtual hall</b> under App Settings → Timing Hardware.</p></details>
  </section>`;

  // [group heading, [folders]]; a folder is { id, title, note, body }
  const SECTIONS: [string, SF.HelpFolder[]][] = [
    [
      'Preparing a rally',
      [
        {
          id: 'setupguide',
          title: 'The setup guide',
          note: 'Eight steps from an empty app to a timed run',
          body: `<ul>
            <li>It shows on <b>Home</b> the first time you open the app: <b>Welcome</b>, <b>Your stages</b>, <b>Drivers</b>, <b>Cars &amp; classes</b>, <b>Timing hardware</b>, <b>Sensor check</b>, <b>Live screens</b> and <b>Test run</b>.</li>
            <li>Every step can be skipped, and its light opens it again. What you type is kept in the Database, so you never type it twice.</li>
            <li><b>Live screens</b> shows every monitor the app found. Pick what each one shows and open it, or let phones follow with a QR code.</li>
            <li>When a step opens another page, a button there brings you back to the guide.</li>
            <li>No hardware yet? The <b>Test run</b> can use imaginary cars. The stages and drivers you made stay; the test does not count for a record.</li>
            <li>Start it again under <b>App Settings → Updates and help → Setup guide</b>, or with <b>Run the setup guide again</b> in Find. Close an open rally first.</li>
          </ul>`
        },
        {
          id: 'firstnight',
          title: 'Your first rally night',
          note: 'From the first stage to the prize giving',
          body: `<ul>
            <li><b>Days before.</b> Put your stages, drivers and cars in the Database. Choose what times each stage in the <b>Timing Desk</b> and walk a car through the <b>Sensor test</b>. Drive the <b>Demo rally</b> on Home once: it shows the whole night.</li>
            <li><b>Make the rally.</b> <b>Rally Setup → Events → New rally</b>: five steps for the name, the stages, the entries, the groups and a last check.</li>
            <li><b>When people arrive.</b> Tick who is here under <b>Check-in &amp; scrutineering</b>. The <b>Event dashboard</b> says what still blocks the start. Print the groups for the wall, and time cards in case the power fails.</li>
            <li><b>Start the rally</b> opens Hall Control. For every car: call it, let it practise, start it, look at the time and accept it. The big button is always the next thing to do.</li>
            <li><b>When a slot is over</b>, press <b>Next slot</b>: every group walks to its next stage.</li>
            <li><b>After the last run.</b> <b>Tools → Final check</b> shows what still needs a look. Wait for protests, then <b>Publish as final</b>.</li>
            <li><b>Prize giving.</b> The results screens show the winner, the classes and the awards. <b>Export</b> makes the PDF. Then <b>Close this rally</b>, and <b>Back up now</b>.</li>
          </ul>`
        },
        {
          id: 'wrongnight',
          title: 'When something goes wrong on the night',
          note: 'A lost device, a wrong time, a tie, no power',
          body: `<ul>
            <li><b>A device does not answer.</b> The stage says so. Its key (<b>F1 to F5</b>) times it until the device is back: press when the car crosses each sensor. A board that had the start lights: <b>Space</b> starts them on the screen. When it stops during the lights, the car goes back to ready and you start again. Or type a stopwatch time with <b>T</b>. Check the cable; a known device connects by itself.</li>
            <li><b>A wrong time.</b> Click the run and choose <b>Edit time</b>, a penalty, or <b>Void · re-run</b>. Give the reason. The old time stays in the audit trail.</li>
            <li><b>The wrong car was called.</b> Before it starts: <b>Shift+C</b> and pick the right one; the first car is next again. After its run: give it a re-run.</li>
            <li><b>Danger on the track.</b> <b>Shift+Esc</b> stops the hall: every countdown stops, and a stage with a relay loses its power. Other stages still have power: take the cars off by hand. Always keep a real switch in the track supply within reach.</li>
            <li><b>The app or the computer stopped.</b> Start it and press <b>Resume the rally</b> on Home. Every accepted time is there. The car that was running shows <b>call it again</b>: press <b>C</b>, or type its stopwatch time with <b>T</b>.</li>
            <li><b>The power fails.</b> Go on with stopwatches and paper time cards. Later: <b>Tools → Paper time cards</b>.</li>
            <li><b>A tie.</b> The rulebook decides: the best time on stage 1, else they share the place. <b>Final check</b> shows both.</li>
            <li><b>A save failed.</b> Press <b>try again</b> in Hall Control. Do not close the rally before it is saved.</li>
          </ul>`
        },
        {
          id: 'home',
          title: 'The Home tab',
          note: 'The rally of tonight, the hall and the cards',
          body: `<ul>
            <li><b>Start the rally</b> shows the rally of tonight with a slot for every stage: who drives, the time, who is next and the timing. The button follows the rally: <b>Start the rally</b>, <b>Open Hall Control</b>, <b>Resume the rally</b>. With no rally yet there is <b>New rally</b>, and ready-made starts such as <b>Club night</b>.</li>
            <li>A stage without timing: <b>Start anyway</b>, and type its times by hand.</li>
            <li>The <b>Demo rally</b> runs on the virtual hall, without hardware. Its runs never count for records, and one click deletes it.</li>
            <li>The three lights in the main bar: <b>Timing</b>, <b>Next run</b> and <b>Sharing</b>. Click one to see what is checked, and what to do about it.</li>
            <li>The cards show the standings, the next rotation, records to beat, the stages, the last rally and more. <b>Weather</b> and <b>Tyres available</b> are there when the rulebook uses them. A rally night, a night with nothing planned and practice each have their own cards.</li>
            <li><b>Customize</b> sets them up: pick the grid with the little squares and a card for every cell. <b>Back to the usual Home</b> undoes it.</li>
            <li>If the app stopped during a rally, a note says so. <b>Resume the rally</b> puts every stage back where it was.</li>
          </ul>`
        },
        {
          id: 'find',
          title: 'Find (Ctrl K)',
          note: 'Every driver, car, stage, rally, setting and Help topic',
          body: `<ul>
            <li>Press <b>Ctrl K</b> on any page, or <b>Find</b> in the menu. Type a few letters: <b>clb</b> finds Club Oval, and one wrong letter still finds it.</li>
            <li>The best match comes first, with what belongs to it: the rallies on a stage, the team and rallies of a driver. The chips show one kind (Drivers, Rallies, Help…).</li>
            <li>On the right: a preview with figures and the actions. <b>Enter</b> does the first, <b>Tab</b> picks another (<b>Its rallies</b>, <b>The results</b>, <b>Edit</b>).</li>
            <li>With nothing typed: <b>Recent</b> and <b>Do</b> (Start the rally, Back up now, Add a driver…). The pages of Hall Control and Results are found by their name. <b>car 12</b>, a time such as <b>41.86</b> or <b>stage 4 car 3</b> finds the runs, <b>s4 pieter</b> a driver on a stage, <b>2:00.50</b> also the car with that total. Type <b>&gt;</b> to see only the things to do.</li>
            <li>Help for the page you are on: the <b>?</b> beside its title, or <b>Shift+F1</b>, opens its article beside the page.</li>
          </ul>`
        },
        {
          id: 'practice',
          title: 'Practice at home',
          note: 'Drive a stage on your own, against a ghost',
          body: `<ul><li>Choose the <b>stage</b>, your <b>car</b>, its <b>setup</b> and a <b>ghost</b>, then press <b>Start the run</b> or <b>Space</b>. <b>Esc</b> calls a run off: nothing of it is saved.</li><li>The stage is timed by the board or the keys you chose in <b>App Settings → Timing Hardware</b>, with the same start lights and jump rule as a rally. With <b>Event conditions</b> off the lights are quick and a jump start always starts again.</li><li>The <b>ghost</b> is your practice PB, your event PB, the stage record or a time from a stage file. The difference is exact at every split; between them the car is drawn at the pace of the ghost.</li><li>Every run is saved by itself with its car and setup. Add a note, or <b>Mark as bad run</b>: it stays in the list and counts for nothing.</li><li>Practice times are your own: they <b>never become club records</b>.</li><li>A run on the <b>virtual hall</b> shows how a stage works. Nothing of it is kept.</li><li>Practice waits while a rally is open in Hall Control.</li></ul>`
        },
        {
          id: 'mybests',
          title: 'Personal bests',
          note: 'Your best on every stage with every car',
          body: `<ul><li>One line for every stage, one column for every car. The quickest car on a stage is <b>purple</b>; a time that is also the stage record is <b>gold</b>. Under it is the difference with the stage record.</li><li>Choose <b>Practice</b>, <b>Events</b> or <b>Both</b>.</li><li>Click a time for its splits, the best time of every sector added up (the ideal run), its setup and how the PB came down.</li><li>A stage of another length, or with other laps, starts new personal bests.</li><li><b>Racing as</b>, at the top of the list on the left, is the driver of this computer.</li></ul>`
        },
        {
          id: 'myruns',
          title: 'Runs and charts',
          note: 'Every run, its splits and five charts',
          body: `<ul><li>Choose a stage and a car, the period and the setups. <b>Bad runs</b> are hidden until you ask for them.</li><li><b>Run Trend</b>: every run with the PB as a step and the stage record as a dashed line. <b>Delta to PB</b>: where a run loses time. <b>Run Spread by setup</b>: which setup is quicker and which is steadier. <b>Run Distribution</b>: how often a time came up. <b>Split Heatmap</b>: the time of every sector.</li><li><b>⋯</b> behind a run changes its setup or note, marks it as a bad run, uses it as the ghost or deletes it. A run of a rally can only be changed there.</li><li><b>Save as CSV</b> writes the runs you see for a spreadsheet.</li></ul>`
        },
        {
          id: 'mygarage',
          title: 'Garage and setups',
          note: 'My cars, with named setups',
          body: `<ul><li>The garage has the cars you drove or are the owner of. <b>Add a car</b> takes one from the Database or makes a new one.</li><li>A <b>setup</b> has a name, tyres, gearing, motor, weight, guide and notes. The one <b>on the car</b> is written with every practice run.</li><li>When you change a setup that already has runs, the app asks: save it as a new setup, or change it for the old runs too. With a new one you can compare them.</li><li><b>Setup notes per run</b> shows what you changed and what it did.</li><li><b>Scrutineering</b> compares the fields of the car with the limits of its class. What the app cannot know has a question mark: look at the car.</li><li><b>Laps since service</b> counts practice and rallies.</li></ul>`
        },
        {
          id: 'mystats',
          title: 'My statistics',
          note: 'Results, stages that suit me, and rivals',
          body: `<ul><li>The figures come from the rallies of your club that are over, or that you were in. Practice is not in them.</li><li><b>Which stages suit me</b> is your average gap to the winner of the stage, per type and surface. Max times are left out.</li><li><b>Compare with a rival</b>: stage by stage, green where you were quicker. Only stages where both of you have a time are compared.</li></ul>`
        },
        {
          id: 'stagelibrary',
          title: 'Stage library',
          note: 'Your stages, and files to share them',
          body: `<ul><li>Every stage of the Database, with its records per class and your best. <b>Practise</b> opens it on the practice page.</li><li><b>Export</b> writes a <b>.sfstage</b> file: the layout, sensors, length and picture. You choose whether the records, names and your own runs go with it.</li><li><b>Import a stage</b> shows what is in a file first. When you already have the stage, choose <b>update</b> or <b>keep both</b>.</li><li>Times from a file are shown with the name of who drove them, and can be your ghost. They are <b>never mixed</b> with the records or results of your club.</li><li>A damaged file, or one of another kind, is refused and changes nothing.</li></ul>`
        },
        {
          id: 'rallies',
          title: 'Events',
          note: 'Make a rally, step by step',
          body: `<ul>
            <li><b>Rally Setup → Events</b> has every rally: this one, the ones to come and the old ones.</li>
            <li><b>New rally</b> asks five things: <b>Name &amp; rulebook</b>, <b>Stages</b> in tonight's order, <b>Classes &amp; entries</b>, <b>Groups &amp; slots</b> and <b>Check &amp; create</b>. You can change all of it later.</li>
            <li>A rally of a championship is the round that is planned for its date. On another date the window asks which round it is, or a new one. It takes the rulebook of the championship; you can choose another.</li>
            <li><b>From a previous event…</b> copies an old rally, so you only change what is different.</li>
            <li>The <b>Event dashboard</b> shows how far you are and <b>what still blocks the start</b>, with a button to put each thing right.</li>
            <li><b>Name, date and rulebook…</b> on the dashboard takes another rulebook, until the start. What you changed for this rally only then starts again.</li>
            <li><b>Rules of this rally…</b> changes a rule for tonight only. The rulebook stays as it is.</li>
            <li>Until the start, the rally follows your stages, drivers, cars and rulebook. From the start on it keeps its own copy, so a later change in the Database does not rewrite a result.</li>
            <li>One rally at a time runs in Hall Control.</li>
          </ul>`
        },
        {
          id: 'entries',
          title: 'Entries, check-in and scrutineering',
          note: 'Who drives which car, and who is here',
          body: `<ul>
            <li>An <b>entry</b> is a driver with a car, in one class. A driver can enter more than one car; the rulebook says how many. The Default rulebook allows one in each class.</li>
            <li>The class, junior and ready-to-run come from the car and the driver. Change them with <b>Change…</b>.</li>
            <li><b>Copy from another rally…</b> takes over a list. <b>Import entries…</b> reads a CSV file: its first line names the columns, Driver and Car, and if you want Class and No.</li>
            <li><b>Check in</b> everybody who is here. A car that is not checked in cannot be called. Somebody who does not come: <b>No-show</b>. Somebody who stops: <b>Withdraw…</b>; the times stay, but the car is not classified.</li>
            <li><b>Scrutineering</b> is off until you switch it on. Then each car gets a checklist: the class, the rear axle, no magnets and so on. The list is in the rulebook, the limits are in the class.</li>
            <li>Somebody who comes after the start is a <b>late entry</b>: choose the driver and the car, or type a new name. A driver who has a car already goes in the same group; in another group two stages can wait for one driver, and the window says in which slots.</li>
            <li>A car that was not called when its group went on: Hall Control names it, at the stage and in the rotation. <b>Call another car…</b> still calls it there.</li>
            <li>A car that fails cannot start until it passes a second check. The Director can let it start; that stays marked.</li>
            <li><b>Parc fermé</b> keeps the cars on their own table between runs. It is off until you switch it on.</li>
          </ul>`
        },
        {
          id: 'groups',
          title: 'Groups and the rotation',
          note: 'Every group on its own stage, all at once',
          body: `<ul>
            <li>A <b>group</b> is a few drivers who go round the stages together, like on a golf course: one stage per time slot. So every stage is in use at the same time.</li>
            <li><b>Make the groups</b> does it for you. The Default rulebook takes 4 drivers in a group, 25 minutes in a slot and 5 minutes to change over.</li>
            <li>Drivers who share a car stay in one group. <b>Keep together</b> does the same for two friends.</li>
            <li>Drag a driver to another group, or drag a group in the rotation to swap it with another. <b>Undo</b> takes a change back. <b>Plan it again</b> makes a new rotation.</li>
            <li><b>Who marshals</b> is on the stage, the rotation and the printed sheet: the driver of the group who just ran, and the last one of the group for its first car. In the rulebook, <b>Who marshals</b> can also take a group without a stage, or show nobody.</li>
            <li>In a group, another driver goes first on every stage. The arrows change the order of one stage.</li>
            <li>A slot that is too short for its group is marked, with the minutes it needs.</li>
            <li><b>Print…</b> makes the groups for the wall, sheets for the marshals, or time cards.</li>
          </ul>`
        },
        {
          id: 'rulebooks',
          title: 'Rulebooks',
          note: 'Every rule of a rally in one place',
          body: `<ul>
            <li>The <b>Default rulebook</b> is built in and cannot be changed. <b>New rulebook</b> or a copy, in <b>Rally Setup → Rulebooks</b>, makes your own.</li>
            <li><b>Simple</b> shows the rules most clubs use, <b>Advanced</b> all of them. A changed rule shows its default beside it. <b>In plain words</b> tells what the rules mean: <b>Print the rule sheet</b> there makes a page for the wall. <b>Differences</b> lists what you changed, or what is not the same as in another rulebook.</li>
            <li><b>Choose the sections</b> hides the parts your club never uses. A hidden part that is switched on stays in the list as a line.</li>
            <li><b>Screens &amp; sound</b> chooses the screens and the audio set that go with the rulebook, for every rally that uses it.</li>
            <li>A rally chooses a rulebook, and can differ from it under <b>Rules of this rally…</b>. A stage can have rules of its own too, such as a shorter max time or a flying start: open the stage in the Database.</li>
            <li>The order is: rulebook, then the rally, then the stage. The last one that says something counts.</li>
            <li><b>Export</b> makes a file for another club; <b>Import a rulebook</b> reads one.</li>
          </ul>`
        },
        {
          id: 'defaultrules',
          title: 'The standard rules',
          note: 'What the Default rulebook says',
          body: `<ul>
            <li><b>Start:</b> 2 practice laps, then a standing start: 5 red lights, a short random wait, green. The clock starts at green.</li>
            <li><b>Jump start:</b> the first one is a restart. The next one costs 5 seconds.</li>
            <li><b>Max time:</b> 120 seconds for a stage. A run that is not finished by then, and a breakdown, count as the max time (<b>MT</b>). The voice warns 20 seconds before.</li>
            <li><b>A stage somebody missed</b> counts as the max time. A <b>DNF</b> on a stage: the car is not classified.</li>
            <li><b>The winner</b> has the lowest total of all stage times. Times show to 0.01 s, and the total adds up the times as you see them.</li>
            <li><b>A tie</b> goes to the faster car on stage 1. Still equal: they share the place.</li>
            <li><b>Late to the line:</b> 10 seconds. The stage desk offers it when a car was called and the call was repeated twice. <b>Wrong car or set-up</b> (wrong configuration): exclusion.</li>
            <li><b>Protests:</b> 10 minutes after the last run.</li>
            <li>Every rule can be changed in a rulebook of your own.</li>
          </ul>`
        },
        {
          id: 'rallygame',
          title: 'Rally game systems',
          note: 'Service, fuel, tyres, damage and weather',
          body: `<ul>
            <li>Five systems, all <b>off</b> until your rulebook switches them on: <b>Rally Setup → Rulebooks</b>. <b>Show only</b>: on the screens and in the calls, never in a time. <b>On the clock</b>: the effect is added to the measured time. They never touch the track power.</li>
            <li>Between two loops of a group, Hall Control shows <b>Service</b> beside the timing boards. Choose tyres, fuel and repairs for each car; over the budget costs time. A car is closed when it is called on its next stage.</li>
            <li>When <b>nobody chooses</b>, the rulebook decides. <b>Automatic</b>: everything is done, and the car can be late. <b>Automatic, within the time</b>: never late, but what does not fit stays damaged. Only there a part at level 3 can be mended by one level instead of as a whole. Or nothing is done.</li>
            <li><b>Tools</b> has the <b>weather</b> per stage and slot, and <b>Give damage</b> with a reason.</li>
            <li>Results show <b>Measured, Effects, Stage time</b>. Click a run to see how an effect was worked out. A dashed mark is show only.</li>
            <li>Luck comes from the <b>seed</b> of the rally: the same seed gives the same night.</li>
          </ul>`
        },
        {
          id: 'phoneservice',
          title: 'Racers choose on their phone',
          note: 'The service card on My car',
          body: `<ul>
            <li>Off by default. In <b>Live Screens</b>, open <b>Phones on the network</b> and switch on <b>Racers choose on their phone</b>. It needs the page <b>My car</b> and a rally with service, tyres or fuel on.</li>
            <li>Between two loops <b>My car</b> opens on the <b>Service card</b> of the car that phone follows: tyres, fuel and repairs against the same budget as on your own card. <b>Done</b> sends it.</li>
            <li>The card is a proposal. Hall Control says how many wait; open the <b>Service park</b> and press <b>Accept</b> or <b>Refuse</b>. The <b>Director</b> page on a phone has the same two buttons, below the stage. The phone of the racer shows which. When you choose for the car yourself, your card counts.</li>
            <li><b>Count at once</b> skips the desk. My car has no login, so anyone on your Wi-Fi can then choose for any car. A card of the desk is still never written over.</li>
            <li>When the car is called on its next stage nothing can be sent any more, and a card that still waits is too late.</li>
            <li><b>My runs</b> on My car shows each run that the game systems changed: the measured time, what a puncture, worn tyres or damage added, and why. It comes with <b>Racers choose on their phone</b>, or by itself with <b>Show what the game systems did</b>. A phone gets this only for the car it follows, but My car has no login: anyone on your Wi-Fi can follow any car.</li>
            <li>Cards that wait are not stored: after a restart of the app the racer sends the card again.</li>
          </ul>`
        },
        {
          id: 'rallyclasses',
          title: 'Classes',
          note: 'Which cars compete with each other',
          body: `<ul>
            <li>A class goes by the year the real car <b>first rallied</b> and by its <b>widest rear axle</b> in millimetres. It can also ask for no magnets, an inline motor, or no ready-to-run cars.</li>
            <li>A new database has three classes. <b>Classic</b>: before 1980, rear axle up to 58 mm. <b>80s &amp; 90s</b>: 1980 to 1999, up to 60 mm. <b>Modern</b>: from 2000, up to 62 mm. <b>Reset to the three eras</b> brings these back.</li>
            <li>All three are without magnets. Classic and 80s &amp; 90s ask for an inline motor, Modern for an inline or an angled one.</li>
            <li>Choose the class in the form of the car, and fill in its year and rear axle there. The card of a car shows a <b>Class check</b>. What is not filled in is asked for, never refused.</li>
            <li>A car outside its class gets a warning at the entry. The rulebook can make that a block.</li>
            <li>Each class has its own results and its own records.</li>
            <li>The same classes are under <b>Rally Setup → Classes</b> and <b>Database → Classes</b>.</li>
          </ul>`
        },
        {
          id: 'rallychampionships',
          title: 'Championships',
          note: 'Rounds, points and the season',
          body: `<ul>
            <li>Make one in <b>Rally Setup → Championships</b>. Every <b>round</b> is a rally, or a date that is still to come.</li>
            <li>The rules come from its <b>rulebook</b>. In the Default rulebook the first three get 25, 20 and 16 points, and the best 4 rounds count. A dropped round is crossed out.</li>
            <li>A tie: most wins, then most second places, then the best last result.</li>
            <li>A round you drove without this app can get its points with <b>Give points</b>.</li>
            <li>Leave the list of <b>drivers</b> empty and everybody scores. With a list, somebody else is a guest.</li>
            <li>A round counts for good when its results are final. Rallies on the virtual hall never count.</li>
            <li>The table is here, in Results, and under <b>Database → Championship standings</b>.</li>
          </ul>`
        },
        {
          id: 'racingrules',
          title: 'Racing Rules',
          note: 'Your club’s rules, written once',
          body: `<ul>
            <li><b>Racing Rules</b> is a tab of its own: one text for the whole club, such as your code of conduct or how a car is put back on the track.</li>
            <li>Write with a little formatting: headings, bold, colours, highlights, lists and alignment. It is saved as you type.</li>
            <li><b>Export to PDF</b> makes a page to print or hang by the stages.</li>
            <li>The rules that work out the results are in the <b>rulebook</b> of the rally. <b>A rulebook in words…</b> prints them, or puts them at the end of your text. Phones show both.</li>
          </ul>`
        },
        {
          id: 'database',
          title: 'Stages',
          note: 'What a stage is, and the form behind it',
          body: `<ul>
            <li>A stage has a <b>name</b>, a <b>length</b> and a <b>type</b>. <b>Lap loop</b>: a number of laps on one lane. <b>Point-to-point</b>: from a start beam to a finish beam, such as a hillclimb. <b>Two-lane crossover</b>: one lap is both lanes. <b>Long loop</b>: one lap that takes minutes.</li>
            <li><b>Start &amp; finish</b>: a standing or a flying start, and where the clock stops. <b>Sensors</b>: what times the stage, and any split beams between.</li>
            <li><b>Max time</b> and <b>Other rules</b>: only when this stage differs from the rulebook. A stage that takes two minutes to drive needs more than the standard 120 seconds.</li>
            <li><b>Two cars, a lane each</b> on a two-lane stage: in <b>Hall Control</b> the desk has a button for each lane, and <kbd>Ctrl</kbd> with the number of the stage changes over. For start lights and power per lane give each lane its own group of pins on the <b>Rally board</b>: choose the same stage for two groups. With one group for both lanes the lights are on the screen.</li>
            <li>Give the length along the slot, in metres. With it and the scale the app can work out the speed.</li>
            <li><b>Artwork</b>: a colour, a code of two or three letters, a picture and a map for the screens.</li>
            <li>When you change the laps, the type or the start, the stage gets new records. The old ones stay in the Record Book.</li>
          </ul>`
        },
        {
          id: 'stagetest',
          title: 'Stage test',
          note: 'Does every sensor of a stage see the car?',
          body: `<ul>
            <li>Choose a stage and push or walk a car through it. Each sensor lights when it sees the car, in the order of the stage.</li>
            <li>A sensor that stays dark, or lights in the wrong place, is named, with what to look at.</li>
            <li>While a rally is open you can only test its own stages. Do it before the first car.</li>
            <li>The same test for the whole hall is under <b>App Settings → Timing Hardware → Sensor test</b>.</li>
          </ul>`
        },
        {
          id: 'garage',
          title: 'Cars',
          note: 'The cars, their class and their service',
          body: `<ul>
            <li>The <b>card</b> of a car shows its picture, or its livery with its number. Click it for its statistics, its best time per stage and the class check.</li>
            <li>For a rally the form has the <b>class</b>, the year the real car first rallied, the rear axle, magnets, the motor and ready-to-run. The class check uses them.</li>
            <li><b>Setups</b> in the form name the tyres and gearing you change between stages, such as Snow or Tarmac.</li>
            <li><b>⋯</b> on a card: duplicate a car, or mark it serviced. A car with a service interval shows <b>Service due</b> in time.</li>
            <li>In the <b>List</b>, tick rows to set the class of several cars at once.</li>
            <li><b>Extra fields…</b> adds fields of your own. <b>View settings</b> chooses what the list or the cards show.</li>
          </ul>`
        },
        {
          id: 'drivers',
          title: 'Drivers',
          note: 'Names, pictures, juniors and people who stop',
          body: `<ul>
            <li>Only a name is needed. A nickname, a three-letter callsign, a country flag and a picture are extra; the screens and the voice can use them.</li>
            <li>With a date of birth and a rulebook that goes <b>by age</b>, the app knows who is a junior. Otherwise you tick it at the entry.</li>
            <li>Click a driver for the runs, the stage wins, the best time per stage and every rally.</li>
            <li><b>Retire</b> somebody who stops: the results stay, but you are not asked about them again. <b>Merge with another driver…</b> joins two cards of the same person.</li>
            <li><b>Import a club list</b> reads a CSV file with Name, Nickname, Callsign and Country. Names you already have are skipped.</li>
            <li><b>Progress</b> on the card shows the best and the average time per month on every stage, in rallies and in practice. Choose one car or class there: with <b>All cars</b> a month with a slower car looks slower.</li>
          </ul>`
        },
        {
          id: 'teams',
          title: 'Teams',
          note: 'Drivers who score together',
          body: `<ul>
            <li>A team has a name, a picture and its drivers. A driver can be in more than one team.</li>
            <li>In a rally everybody drives for their own time. A team scores in a <b>championship</b>, when its rulebook has the <b>Team table</b> on. The best 2 drivers count, unless you change that.</li>
            <li>The <b>Team Name</b> and <b>Team Picture</b> widgets show the team of the car on a stage. The voice can say it with {team}.</li>
            <li>A driver who is deleted leaves the team.</li>
          </ul>`
        },
        {
          id: 'makers',
          title: 'Car make logos',
          note: 'One logo for every car of a make',
          body: `<ul>
            <li>The makes come from the <b>Manufacturer</b> of your cars. Fill that in first.</li>
            <li><b>Choose…</b> adds a logo. An SVG file, or a PNG with a see-through background, looks best.</li>
            <li>Every car of the make then shows it, and so does the <b>Car Make Logo</b> widget.</li>
            <li>No logos come with the app.</li>
          </ul>`
        },
        {
          id: 'recordbook',
          title: 'Record Book',
          note: 'The fastest run per stage and class',
          body: `<ul>
            <li>One table: a row for every stage, a column for every class, and one for <b>Overall</b>. Click a time to see how the record fell, and the best time of every car.</li>
            <li>The first accepted run on a stage is its first record. The time that was driven counts, without penalties. A max time and a run with a jump start never count. A time by hand counts, with an <b>M</b>, unless the rulebook says no.</li>
            <li>Another number of laps, type or start has records of its own.</li>
            <li><b>Tonight’s</b> shows only the stages of the open rally. Practice bests are kept apart from the records.</li>
            <li>Rallies on the virtual hall never set a record.</li>
            <li>Search a driver or a car to see only their records. The list can be saved as a CSV or a PDF.</li>
          </ul>`
        },
        {
          id: 'pastrallies',
          title: 'Rally results and championship standings',
          note: 'Every rally of the club',
          body: `<ul>
            <li><b>Rally results</b> lists every rally that was driven, with the winner, the total and the class winners. Open one for its standings, the matrix, the audit trail and the exports.</li>
            <li>Rallies on the virtual hall are not in this list.</li>
            <li><b>Championship standings</b> shows the season: a column for every round, the points and the gap. Choose drivers, juniors, teams or a class where the championship has them.</li>
            <li>A round that is not final yet is marked provisional. Its points are shown, and count when its result is published.</li>
            <li>Rounds and points are changed under <b>Rally Setup → Championships</b>.</li>
          </ul>`
        },
        {
          id: 'statistics',
          title: 'Statistics',
          note: 'Drivers, cars and stages in figures',
          body: `<ul>
            <li>Choose <b>Drivers</b>, <b>Cars</b> or <b>Stages</b>, search a name, or sort by another column. Click a name for its own page.</li>
            <li><b>Drivers and cars</b>: rallies, runs, stage wins, class wins, max times, the average gap and the records they hold.</li>
            <li><b>Stages</b>: the record, the average, how far the times are apart, and the max times.</li>
            <li>Runs count as soon as they are accepted. Wins, places and gaps count when a rally is final.</li>
            <li>Practice and rallies on the virtual hall never count.</li>
          </ul>`
        }
      ]
    ],
    [
      'The rally night',
      [
        {
          id: 'hallcontrol',
          title: 'Hall Control',
          note: 'Every stage of the rally on one page',
          body: `<ul>
            <li>Hall Control opens when you start a rally. The <b>bar on top</b> says what every stage is doing and what needs you first.</li>
            <li>Each stage has a <b>desk</b>: the car, the clock, the next car, and ten buttons. The lit button is the next thing to do. A button you cannot use now is dimmed.</li>
            <li>One desk has the keys. Choose it with a click or <b>Ctrl+1</b> to <b>Ctrl+5</b>. <b>All stages</b> shows them together; the number of a stage shows it large.</li>
            <li><b>Next slot</b> sends the groups to their next stage. A group that is not done stays where it is, and the next group waits for it.</li>
            <li><b>Announce</b> reads out the standings. <b>Run screen</b> fills the screen with the stages, for a guest or a second monitor. For a TV of its own, use <b>Live Screens</b>. <b>Hall stop</b> stops every stage, and takes the power off those with a relay.</li>
            <li><b>Tools</b> has the rest: call another car, paper time cards, close a stage, results, the final check, the audit trail, the whole rotation, the voice, and <b>Close this rally</b>.</li>
            <li>You can open other pages while the rally runs. The <b>Hall Control</b> tab and the strip on top bring you back.</li>
          </ul>`
        },
        {
          id: 'run',
          title: 'A run from call to result',
          note: 'What a desk does, step by step',
          body: `<ul>
            <li><b>Call car</b> (C): the next car of the group is called by the voice. Not there? <b>C</b> again repeats the call. The Default rulebook also repeats it after 90 seconds.</li>
            <li><b>Practice</b> (P): the practice laps. They never count. The number of laps is in the rulebook.</li>
            <li><b>Start</b> (Space): the red lights, then green. With a flying start the button says <b>Arm</b>, and the first crossing starts the clock.</li>
            <li><b>Jump start</b>: the desk stops the car and waits for <b>Restart</b>. Next time it is a penalty.</li><li>Is the car put back after an early start? When it then crosses the line just after the green, sooner than any lap, that is its start and not a lap. The desk says so. Not right? Say <b>It was a lap</b> on the desk.</li>
            <li><b>Running</b>: the clock, the splits, the gap to the best, and the seconds to the max time. <b>Max time</b> (B) is for a breakdown. <b>Note</b> (M) keeps what the marshal saw.</li>
            <li><b>Finished</b>: the time shows as provisional. <b>Accept</b> (Enter) makes it count. <b>Next car</b> (N) accepts it and calls the next.</li>
            <li><b>Stopped by the marshal</b>: the clock goes on. The power is off only when a relay switches this stage; the desk says which. <b>Continue</b>, or give a <b>Re-run</b> with a reason.</li>
            <li>When every run of a stage is done: <b>Tools → Close this stage</b>. With a relay its power goes off. <b>Reopen this stage</b> is in the same place.</li>
          </ul>`
        },
        {
          id: 'hallkeys',
          title: 'The keys of Hall Control',
          note: 'Run a stage without the mouse',
          body: `<ul>
            <li><b>For the desk with the keys:</b> <b>C</b> call, <b>P</b> practice, <b>Space</b> start, <b>Esc</b> stop, <b>B</b> max time, <b>Enter</b> accept, <b>R</b> re-run, <b>N</b> next car, <b>M</b> note, <b>T</b> type a time.</li>
            <li><b>Which desk:</b> <b>Ctrl+1</b> to <b>Ctrl+5</b>, or <b>Tab</b> for the next one. <b>Shift+C</b> calls another car.</li>
            <li><b>The hall:</b> <b>G</b> next slot, <b>A</b> announce, <b>F11</b> run screen, <b>Shift+Esc</b> hall stop.</li>
            <li><b>Timing by key:</b> <b>F1 to F5</b> are stages 1 to 5, whichever desk has the keys. One key is every sensor of its stage in turn. With <b>Ctrl+Shift</b> it takes the last press back; with <b>Ctrl</b> it types a time.</li>
            <li>The timing keys work when the device of the stage fails. You can set them to always or never, and choose other keys: <b>App Settings → Timing Hardware → Keyboard backup</b>.</li>
            <li><b>Shift+F1</b> opens this Help.</li>
          </ul>`
        },
        {
          id: 'corrections',
          title: 'Typing and correcting a time',
          note: 'A stopwatch time, a penalty, a re-run',
          body: `<ul>
            <li><b>Type time</b> (T) takes a time from a stopwatch: <b>27.10</b>, <b>1:02.34</b>, or laps added up, <b>12.10+11.86</b>. A typed time is marked <b>M</b> in every result.</li>
            <li><b>To correct a run</b>, click it in Hall Control or in Results. <b>Edit time</b> changes the time, <b>Time penalty</b> adds or takes off seconds, <b>Void · re-run</b> lets the car run again, <b>Max time</b> and <b>DNF</b> do what they say. <b>More</b> has Did not start, Excluded and an earlier attempt.</li>
            <li>The window shows the <b>beams as the board saw them</b>, so you can see what went wrong, and <b>what this changes</b> in the places before you save.</li>
            <li>Every change asks for a <b>reason</b>. The old value stays in the <b>Audit trail</b> (Tools), where <b>Undo last</b> takes the last change back.</li>
            <li><b>Wrong configuration:</b> a car that fails a check after it has driven gets what the rulebook says: seconds, max time, or exclusion. <b>Wrong configuration counts for</b> in the rulebook says how far back: every stage since the last check that passed, or only the last stage driven. A car that never passed a check: since the start of the rally. An undo puts back all the times at once.</li>
            <li><b>Paper time cards</b> (Tools) types a whole stage at once: a time, MT, DNF or DNS for each car.</li>
          </ul>`
        },
        {
          id: 'latestart',
          title: 'Late start, or a missed start beam',
          note: 'When the first crossing after green comes late',
          body: `<ul>
            <li>On a lap stage the first crossing after green is the car that leaves. When it comes so late that it can be a whole lap, the desk says <b>Late start, or the start beam missed the car</b>.</li>
            <li><b>It was a late start</b> keeps it that way. <b>It was a lap</b> counts from green: the laps and the time follow at once.</li>
            <li>Say it on the desk, or on the <b>Director</b> page of a phone, while the car drives or before you accept. After that: click the run and choose it there, with a reason. Without an answer it counts as a late start.</li>
            <li>A car that <b>left early</b> and got a penalty or a note: the desk asks the same of its next crossing. <b>It was the start</b> when the car was put back, <b>It was a lap</b> when it drove on.</li>
            <li>From <b>point to point</b> with the clock from the departure it asks: was that its start? <b>Yes</b> times the car from there, <b>No</b> from green. Without an answer: from green.</li>
            <li>How late is late? <b>Late start or missed start beam, after</b> in the rulebook. 0 is automatic: from the lap times and the length of the stage.</li>
            <li>With a <b>flying start</b> no lap can be counted back. The app says that the run is a lap short, or that only a beam further on saw the car. Let it run again, or type its time.</li>
          </ul>`
        },
        {
          id: 'results',
          title: 'Results',
          note: 'Standings, stage times, awards and exports',
          body: `<ul>
            <li>Open them with <b>Tools → Results</b> in Hall Control. An old rally: <b>Database → Rally results</b>. Everything is <b>Provisional</b> until the final check.</li>
            <li><b>Standings</b>: overall, per class or per group. While groups have driven different stages, only the stages they all have are compared.</li>
            <li><b>Stage matrix</b>: every car and every stage in one table. <b>MT</b> is a max time, <b>M</b> a time by hand (a key or a stopwatch), <b>R</b> a re-run.</li>
            <li><b>Stage results</b>: one stage, with the splits. Click a time to see the run, and to correct it. <b>Show on Screen 2</b> puts these results on a live screen, until you take them off. A finish may still jump in there.</li>
            <li><b>Side awards</b>: best junior, best ready-to-run car, and the others your rulebook has on.</li>
            <li><b>Championship</b>: the points after this round.</li>
            <li><b>Export</b>: the rally report and time cards as PDF, a CSV file for a spreadsheet, and a picture or a text table to post online. <b>Web page</b> saves all results as one file that every browser opens; the app sends it nowhere.</li>
          </ul>`
        },
        {
          id: 'finalcheck',
          title: 'The final check',
          note: 'From provisional to final',
          body: `<ul>
            <li>Open <b>Final check</b> in Results, or <b>Tools → Final check</b>. It goes through the night for you: runs without a time, runs not accepted, penalties, protests, max times, typed times, changes, scrutineering and ties.</li>
            <li><b>Green</b> is good. <b>Amber</b> asks you to look. <b>Red</b> stops the publication until it is settled.</li>
            <li><b>Your changes</b> lists what the Director changed, with the reason and what it did to the places.</li>
            <li><b>A tie</b> shows both cars side by side and the rule that decided.</li>
            <li><b>A protest</b>: note it, and the results wait until it is settled. The Default rulebook gives 10 minutes for it.</li>
            <li><b>Publish as final</b> locks the rally, and its round counts for the championship.</li>
            <li>A mistake after that? <b>Unlock</b> asks for a reason, and the results are provisional again. Publish them again when you are done.</li>
          </ul>`
        },
        {
          id: 'scoring',
          title: 'Scoring explained',
          note: 'Totals, max time, penalties, ties, points and speed',
          body: `<ul>
            <li><b>App Settings → Scoring explained</b> answers questions about the results, each with an example you can change.</li>
            <li>Type other times in <b>Try it</b>, or change a rule under <b>What if the rule was…</b>. Nothing is saved. The numbers come from the same engine that times the rally.</li>
            <li><b>The rules</b> are the ones of the rally that is open in Hall Control, or the Default rulebook when no rally is open.</li>
            <li>The total is every stage time added up, penalties included; the lowest total wins. A run that is not finished gets the max time (MT).</li>
            <li>A tie goes to the car the rulebook puts first, usually the faster one on stage 1. Still equal: the place is shared and the next place is skipped.</li>
            <li>In the championship only the best rounds count when the rulebook says so; a dropped round is crossed out.</li>
            <li><b>Save as a sheet…</b> makes one page of all questions, to print for the wall.</li>
          </ul>`
        },
        {
          id: 'director',
          title: 'Rally Director',
          note: 'Penalty steps, and the Director on a phone',
          body: `<ul>
            <li>The <b>Director</b> is the person who runs the rally in Hall Control. Corrections, penalties and the final check are the Director's.</li>
            <li><b>Penalty steps</b>: the seconds on the buttons of <b>Time penalty</b> when you correct a run. The standard is 5, 10 and 30. Type up to 6 values, with commas.</li>
            <li><b>Reasons</b> and <b>Marshal notes</b>: the words that are offered with a correction and with a note. Put in your own, one on a line.</li>
            <li><b>Keys of Hall Control</b>: another key for a button of a desk. The key caps show the key you chose.</li>
            <li><b>Director page</b>: which buttons a phone has. <b>Did not finish</b> and <b>Championship points</b> are off until you turn them on.</li>
            <li><b>Championship points</b>: the steps for points that the Director gives or takes in a round of a championship, each with a reason. In <b>Results</b>, under <b>Championship</b>, use <b>Give points</b>; they can be taken off again there.</li>
            <li><b>Phones and tablets</b>: the password for the Director's page on another device. Without a password that page stays closed to other devices.</li>
            <li>A <b>QR code</b> lets one phone in without typing the password.</li>
          </ul>`
        }
      ]
    ],
    [
      'Making it yours',
      [
        {
          id: 'custom',
          title: 'Customization',
          note: 'Layouts, rows, the results screen, sound and pictures',
          body: `<ul>
            <li><b>Layout Editor</b> makes the pages of your screens from widgets. <b>Leaderboard Editor</b> designs one row of the standings.</li>
            <li><b>Chart Editor</b> and <b>Widget Builder</b> make charts and widgets of your own, to use in any layout.</li>
            <li><b>Rally Results Screen</b> chooses what shows after the rally.</li>
            <li><b>Audio sets</b> holds what the voice says. <b>Picture sets</b> holds your own pictures; what you leave empty is drawn by the app.</li>
            <li><b>Plugin Pages &amp; Tools</b> has what plugins add.</li>
            <li>You do not need any of it for a rally: the app comes with layouts, a results screen and a voice.</li>
          </ul>`
        },
        {
          id: 'rallylayouts',
          title: 'Rally layouts and stages',
          note: 'Ready-made layouts, which stage a widget shows, and the sample rally',
          body: `<ul>
            <li>Nine <b>ready-made layouts</b> are in the list the first time you open it. Change them as you like: they are never overwritten. One you deleted comes back with <b>Put back the ready-made layouts</b>.</li>
            <li>The <b>Rally</b> folder is the first in the widget list. A widget about one stage asks <b>Which stage</b>: <b>a fixed stage</b>, <b>this screen's stage</b> (set per screen in Live Screens) or <b>follow the active stage</b>, which jumps to the stage where something just happened.</li>
            <li><b>Two cars at once</b>: with a car on each lane a widget shows both, each with its lane, clock and state. Choose <b>Lane 1</b> or <b>Lane 2</b> for one.</li>
            <li><b>Duplicate for next stage</b> copies the selected widgets and moves a fixed stage on by one: one tile becomes a row of tiles. <b>Guidelines</b> divide the page for 1, 2, 4, 5, 6 or 8 stages.</li>
            <li>A layout is <b>made for</b> the whole hall or for one stage (Page settings). An amber ring marks a widget that would stay empty.</li>
            <li><b>Try it</b> plays a sample rally at eleven moments, from a car to the line to the rally finished. Nothing is saved.</li>
            <li>The other folders hold single values of the car on a stage: names, the car, lap times, splits, places, gaps and deltas. <b>Any Value of the Rally</b> shows every value of the list, also in a leaderboard row.</li>
            <li><b>Stage highlights</b> (under Stage states) flash a widget at a split, a finish, a class best, a stage best, a new leader and max time, each in its own colour.</li>
          </ul>`
        },
        {
          id: 'rallywidgets',
          title: 'The widgets of a rally',
          note: 'What is in each folder of the widget list',
          body: `<ul>
            <li>Stage Card, Car on Stage and On Stage Now can show the tags of a driver.</li>
            <li><b>Rally</b>: cards about a stage (Stage Card, Stage Clock, Split Board, Next Car, Who Marshals) and about the event (Rally Standings, Class Standings, Stage Matrix, Group Rotation, Time Card, Side Awards).</li>
            <li><b>Clocks</b>: the stage clock in ten styles, and the state of a stage as a flag. A clock can also show the time of day, the time left in the slot, or the <b>elapsed time of the event</b>: from the first call until every run has a result.</li>
            <li><b>Driver</b> and <b>Slotcar</b>: the name, picture, flag, team, class and speed of the car on a stage.</li>
            <li><b>Average Stage Speed</b> shows after the finish of a run, and needs the length of the stage. It follows <b>App Settings → Display and units</b> (km/h or mph, scale speed or the speed of the model), or its own choice.</li>
            <li><b>Times and records</b>: laps, splits, the rally total, the personal best and the stage record. <b>Time Penalties</b> shows the penalty on this run, all penalties in the rally total, or both.</li>
            <li><b>Places and deltas</b>: the position, the gap, and how far a time is from the best.</li>
            <li><b>Standings rows</b> uses a row design of your own. <b>Charts</b> shows a chart design. <b>Event pictures</b> has the logo.</li>
            <li><b>Custom</b>: your own text with {variables}, a picture, or any value of the rally.</li>
            <li>Widgets for fuel, tyres, damage and weather are in <b>Rally</b> too. They stay empty when the system is off.</li>
          </ul>`
        },
        {
          id: 'rallyfinished',
          title: 'Rally results screens',
          note: 'The winner, the classes and the story of the rally',
          body: `<ul>
            <li>When the results are final, Hall Control shows the winner, and then a page at a time: the result, the classes, the stage wins, the rally story and the awards. <b>Back to Hall Control</b> or Esc puts it away.</li>
            <li>Choose the look and the pages under <b>Customization → Rally Results Screen</b>. There you also switch the <b>Provisional or Final</b> stamp off for every screen.</li>
            <li>The <b>Results Wall</b> widget shows these pages in turns on a hall screen. It can also show the matrix, and where the groups go next.</li>
          </ul>`
        },
        {
          id: 'rowdesigns',
          title: 'Leaderboard Editor',
          note: 'One row, used for every car in the standings',
          body: `<ul>
            <li>Place the widgets of one row: the position, the car number, the name, the class, the total and the gap. Every car in the standings gets that row.</li>
            <li><b>Any Value of the Rally</b> puts any other value in the row, such as the time on one stage.</li>
            <li>To use a design, add <b>Standings in Rows of Your Own</b> to a layout and choose it there. The same widget chooses the class and the order.</li>
            <li><b>Row colours</b> gives a row a colour for what its car is doing: a DNF, a max time, provisional (finished, not accepted yet), on stage now, a time penalty, the leader of the rally, the leader of its class, and all stages done. <b>Use</b> switches a state on or off. The first in the list that fits wins.</li>
            <li>A change in a design changes every layout that uses it.</li>
          </ul>`
        },
        {
          id: 'layouteditor',
          title: 'Placing widgets',
          note: 'Snapping, the pink lines and Tidy to grid',
          body: `<ul>
            <li>A widget you drag <b>snaps</b> to the grid (5 units), to the edges of other widgets and to your guidelines. A <b>pink line</b> shows where an edge lines up exactly.</li>
            <li>Hold <b>Ctrl</b> (Cmd on a Mac) while you drag to snap to the grid only. Untick <b>Snap to grid, widgets and guidelines</b> to move freely.</li>
            <li><b>Arrange</b> (side panel): type the exact place and size under <b>Position and size</b>. <b>Tidy to grid</b> moves every edge of the selected widgets to the nearest grid line.</li>
            <li>Select several widgets with Shift-click or a rectangle, or all with Ctrl+A.</li>
            <li>A custom text with a word it does not know is ringed in amber; the side panel says which word to use.</li>
            <li><b>Undo</b> takes back every step.</li>
          </ul>`
        },
        {
          id: 'arranging',
          title: 'Arranging several widgets',
          note: 'Align, spread out, one size, mirror and resize',
          body: `<ul>
            <li>Select several widgets (Shift-click, a rectangle, or Ctrl+A). In <b>Arrange</b> (side panel): <b>Align</b> them, <b>Spread out evenly</b> (three or more; the outer two stay), or give them all one <b>Width</b> and <b>Height</b>.</li>
            <li>Drag a corner of the dashed frame to <b>resize them all together</b>.</li>
            <li><b>Mirror</b> swaps left and right in the selection or across the page, or flips top to bottom.</li>
            <li><b>Duplicate for next stage</b> copies the selected widgets and moves their stage on by one.</li>
            <li><b>Layer</b> changes which overlapping widget is on top.</li>
            <li>Each action is one step: <b>Undo</b> brings everything back.</li>
          </ul>`
        },
        {
          id: 'widgetappearance',
          title: 'Widget appearance',
          note: 'Backgrounds, borders, stripes and depth',
          body: `<ul>
            <li>Select a widget in the Layout Editor. <b>Content</b> chooses what it shows; <b>Look</b> controls its surface: solid, a gradient or none, in the colours of the theme, of the stage or your own.</li>
            <li>Border and stripe have their own colour. The stripe can be at the top, the left or the right.</li>
            <li>The settings are in folders: <b>Arrange</b>, <b>Content</b>, <b>Text</b>, <b>Look</b>, <b>Effects</b>, <b>Stage states</b> and <b>Saved styles</b>. Click a line to change it. Seldom-used settings are under <b>More settings</b>.</li>
            <li>An amber dot marks what you changed; <b>Back to standard</b> undoes it for that subject. <b>Find a setting</b> searches them all.</li>
          </ul>`
        },
        {
          id: 'widgetdefaults',
          title: 'Layout defaults and copying a look',
          note: 'Set it once for the whole layout',
          body: `<ul>
            <li><b>Widget appearance</b> in the toolbar sets the look of every widget in this layout, also of the ones you add later. A widget's own setting wins.</li>
            <li><b>Back to standard</b> in a widget's subject (Background, Border…) makes it follow the layout again.</li>
            <li><b>Copy the look</b> and <b>Paste the look</b> (Saved styles) put the look of one widget on others. Select several to paste on all of them. The stage, place, size and title stay as they are.</li>
            <li><b>Undo</b> and <b>Redo</b> work for this too.</li>
          </ul>`
        },
        {
          id: 'widgetstyles',
          title: 'Saved widget styles',
          note: 'A look you can use again',
          body: `<ul>
            <li><b>Saved styles</b> keep the whole look of a widget: colours, border, shape, fonts, glow and effects. What it shows, its place and its size are not part of it.</li>
            <li><b>Use it</b> puts a copy on the selected widget. <b>Use it and follow its changes</b> links it, so several widgets change together.</li>
            <li><b>Update linked widgets</b> gives them all the look of the selected widget.</li>
            <li>Styles belong to the layout and go along when you export it. You can export one style for another layout.</li>
          </ul>`
        },
        {
          id: 'widgettext',
          title: 'Widget text and numbers',
          note: 'Sizes, long names, decimals and outlines',
          body: `<ul>
            <li><b>Automatic</b> fits the text in the space there is. <b>Manual</b> keeps the size you choose; <b>Shrink to fit</b> makes it smaller only when it must.</li>
            <li>Long names can wrap, stay on one line, or be shortened with dots.</li>
            <li><b>Numbers</b> (under Text) sets the decimals you see. A rally shows its times as its rulebook says, unless you choose otherwise here. What is stored never changes.</li>
            <li><b>Shadow and outline of the text</b> helps on a busy background.</li>
            <li>Look at a layout on the real screen, from where people sit. Small text that is fine on your desk is often too small in a hall.</li>
          </ul>`
        },
        {
          id: 'widgetfonts',
          title: 'Widget fonts',
          note: 'Bundled fonts and High Visibility',
          body: `<ul>
            <li>Open <b>Text</b> of a widget to choose a font for the title, the value and the small text. <b>Follow layout</b> uses the fonts of the layout.</li>
            <li>Inter, Barlow Condensed and Roboto Mono are in the app and look the same on every screen.</li>
            <li><b>High Visibility fonts</b> chooses heavy letters that read well from a distance.</li>
            <li><b>Browse installed fonts</b> lists the fonts of this computer. Another computer or a phone that does not have the font shows Inter.</li>
          </ul>`
        },
        {
          id: 'laphighlights',
          title: 'Stage highlights',
          note: 'A short flash when something happens',
          body: `<ul>
            <li>A widget about a stage can flash at a split, at the finish and at the max time. A leaderboard and a hall-wide clock stay calm.</li>
            <li>Set it for a whole layout under <b>Widget appearance</b>, or for one widget under <b>Stage states → Stage highlights</b>.</li>
            <li>A class best, a personal best, a stage best or record, a new leader and the max time each have their own colour. One finish gives one flash: the best news wins.</li>
            <li>Choose what flashes, how bright and how long. The preview buttons show it.</li>
          </ul>`
        },
        {
          id: 'widgetrules',
          title: 'Colours by a rule',
          note: 'Your own rules and warnings',
          body: `<ul>
            <li><b>My own rules</b> (under Stage states) colour the text, border, stripe or background when a value matches, such as a gap under one second.</li>
            <li>The first rule that matches wins, so put the strictest rule on top. A missing value never matches.</li>
            <li><b>Warnings</b> chooses whether a widget is coloured for a warning, and what is coloured: the background, the text, or the text and the border.</li>
          </ul>`
        },
        {
          id: 'delta',
          title: 'Delta widgets',
          note: 'How far a time is from the best',
          body: `<ul>
            <li>The folder <b>Places and deltas</b> compares the car on a stage with the <b>Stage Best</b>, the <b>Class Best</b>, the <b>Personal Best</b> or the <b>Stage Record</b>.</li>
            <li>Green with a minus is faster, red with a plus is slower.</li>
            <li>The difference is taken at every split or lap, and at the finish. Before the first one there is a dash.</li>
            <li>You can put the badge beside the time or below it, and change the colours, the arrow and the decimals.</li>
          </ul>`
        },
        {
          id: 'clockstyles',
          title: 'Clock styles',
          note: 'Ten looks for the stage clock',
          body: `<ul>
            <li><b>Stage Clock, ten styles</b> is in the folder Clocks. Choose the <b>Clock style</b>, such as Original, Digital, Pit Wall or LED board.</li>
            <li>It can show the stage time, the time left until the max time, the current lap, the time of day, or the time left in the slot.</li>
            <li>The digits can follow the state of the stage: green while a car runs, red at the max time. Switch that off to use your own colour.</li>
            <li>A style only changes the look, never the timing.</li>
          </ul>`
        },
        {
          id: 'widgetworkshop',
          title: 'Widget Builder',
          note: 'Your own widgets, and where they are used',
          body: `<ul>
            <li><b>New canvas widget</b> starts with an empty widget. Add values, text, pictures, icons and meters, and drag them where you want them.</li>
            <li><b>Available values</b> lists what a block can show.</li>
            <li>A <b>simple widget</b> is one line of text with {variables}, or a picture that changes with a rule.</li>
            <li>Each card says which layouts use the widget (<b>Used in</b>). <b>Add to a layout…</b> puts it on one.</li>
            <li>When you save a change, the app asks if the layouts that use it should <b>update</b> too, or keep their copies.</li>
            <li>Your widgets are in the Layout Editor under <b>My widgets</b>.</li>
          </ul>`
        },
        {
          id: 'widgetfreecanvas',
          title: 'Widget Builder: arranging the canvas',
          note: 'Drag, resize, group, align and lock',
          body: `<ul>
            <li>Drag a block to move it, and drag its handles to resize it. <b>Snap</b> uses a grid; hold Alt to move freely.</li>
            <li>Shift-click selects several blocks. <b>Group selection</b> moves them together; Alt-click picks one inside a group. <b>Ungroup</b> takes the group apart.</li>
            <li><b>Position &amp; size</b> has the exact numbers. <b>Bring to front</b> and <b>Send to back</b> are for blocks that overlap. Lock keeps a block in its place.</li>
            <li>The arrow keys move a block by 1 pixel, with Shift by 10. Escape stops a drag. Every move is one step of Undo.</li>
            <li>A block can have rules: hide it, or change its text or icon, when a value matches.</li>
          </ul>`
        },
        {
          id: 'charteditor',
          title: 'Chart Editor',
          note: 'Laps and stage times as a chart',
          body: `<ul>
            <li>Make a design in <b>Customization → Chart Editor</b>. Then add <b>Charts → Rally Chart</b> to a layout and choose it there.</li>
            <li>Kinds of chart: Stage Times, Driver Comparison, Delta Trend, Spread of the Stage Times, Distribution, Position History, Stage Heatmap and Live Track.</li>
            <li><b>Which cars</b>: the top of the standings, one class, one group, the cars on a stage now, or cars picked by hand. <b>How many</b> goes from 3 to 20. When they do not all fit, the chart says so. A widget can choose its own cars in the Layout Editor.</li>
            <li><b>Position History</b> shows the places after each slot, or after each stage. A dashed line is provisional: the groups had run different stages.</li>
            <li><b>Live Track</b> shows where the car is on every stage, or on one. That is certain at every split, lap line and finish. In between, the car moves at the pace of the runs before it. The app does not know the real shape of a stage: the road shows its kind.</li>
            <li>Changing a design changes every widget that uses it. Duplicate it first to try something else.</li>
            <li>The preview in the editor uses the sample rally. A chart only shows times; it never changes a result.</li>
          </ul>`
        },
        {
          id: 'audio',
          title: 'Audio sets',
          note: 'What the hall says, and when',
          body: `<ul>
            <li>An <b>audio set</b> holds the voice and a sentence for every call: a car to the line, the max time, a stage time, a new leader, the next slot, the final results.</li>
            <li>Make one under <b>Customization → Audio sets</b>. <b>Use in the hall</b> on its card makes it the voice of Hall Control. Without one, the quiet standard set speaks.</li>
            <li>Switch the voice on or off during a rally under <b>Tools → Voice calls</b>.</li>
            <li>Each call can be on or off, and can have several sentences; one is chosen by chance. You can also use a sound file, up to 10 MB.</li>
            <li><b>Insert</b> puts a word such as {driver}, {no} or {stagename} in a sentence.</li>
            <li>The sound comes from the computer that runs the rally.</li>
          </ul>`
        },
        {
          id: 'audiobooth',
          title: 'Commentary Booth',
          note: 'The voice, presets, several stages, driver names and a sample rally',
          body: `<ul>
            <li><b>The voice &amp; presets</b>: the voice, its speed and pitch, how drivers are called, and the speaker it <b>Plays on</b>. Type a sentence and press <b>Hear it</b>.</li>
            <li><b>How much it says</b>: Quiet club night, Full commentary or Stage-side only. Choosing one shows what changes first; your own sentences and recordings stay.</li>
            <li><b>Several stages</b>: calls say their stage when more than one is at work, and stay silent while start lights count down. A stage can have its own speaker.</li>
            <li><b>Who goes first</b>: the call for a car that still has to come to the line is never skipped. An urgent call, such as a jump start, can interrupt a time or other news; you can switch that off.</li>
            <li><b>When it is said</b>: the minutes before the rally, or before a slot or a break ends, and how close "So close" is.</li>
            <li><b>Use in the hall</b> on the card of a set makes it the voice of Hall Control. Without one, the quiet standard set speaks.</li>
            <li><b>Play a sample rally</b> plays your set in about a minute, and shows what was said.</li>
            <li><b>Driver names</b>: when the voice says a name wrong, write it as it sounds (Byorn for Bjorn), record it, or choose a sound file.</li>
            <li>More voices: the app uses the SAPI voices of Windows. Windows does not offer its newer Natural and Neural voices to programs.</li>
          </ul>`
        },
        {
          id: 'look',
          title: 'Look and feel',
          note: 'Theme, size, units, name and logo',
          body: `<ul>
            <li><b>App Theme</b>: a ready-made colour theme, or your own colours. <b>Rally</b> has the brown of a gravel road, the white of a stage board and the rally red.</li>
            <li><b>Display and units</b>: the size of the app, how much cards stand up from the page (<b>Depth</b>), km/h or mph, metres or feet, and how sharp the pictures you add are kept. The speed of a stage can be that of the model or at the scale of a real car.</li>
            <li>The decimals there are for pages outside a rally. A rally shows its times as its rulebook says.</li>
            <li><b>Home and club</b>: the name of the app, a welcome, a picture across the top of Home and your club logo. The Logo widgets use the same logo.</li>
          </ul>`
        },
        {
          id: 'picturesets',
          title: 'Picture sets',
          note: 'Your own pictures for the widgets',
          body: `<ul>
            <li>A <b>picture set</b> replaces what the app draws, such as flags, start lights and avatars.</li>
            <li>Make a set once under <b>Customization → Picture sets</b>, then choose it in the widget of any layout.</li>
            <li>Five kinds: <b>Stage status</b> (the flag), <b>Start lights</b>, <b>Avatars</b> for drivers without a picture, <b>Class badges</b> and <b>Stage pictures</b>.</li>
            <li>Badges and stage pictures come from the Database. To show others in one layout, choose the set in the Layout Editor under <b>Page settings</b>. A class or stage without a picture in the set keeps its own.</li>
            <li>What you leave empty is drawn by the app.</li>
            <li>Browsers and phones show the pictures of the Database, not those of a set.</li>
          </ul>`
        }
      ]
    ],
    [
      'Hardware, data and settings',
      [
        {
          id: 'stagetiming',
          title: 'What times the stages',
          note: 'The Timing Desk, Devices, the sensor test and the backup keys',
          body: `<ul>
            <li><b>Timing Desk</b> (App Settings, Timing Hardware): a card per stage with what times it, a live light per sensor, the last crossing and its backup key. Click the source to change it. A problem is said on the card, with the button that puts it right.</li>
            <li><b>Devices</b> work <b>at the same time</b>, and a known one connects by itself. <b>Add a device</b> asks what it is and which port it is on.</li>
            <li><b>Sensor test</b>: walk a car through a stage. Every sensor lights in turn, with the time between them; double pulses and swapped sensors are named. Reed switches do not work: rally cars have no magnets.</li>
            <li>A lane of a <b>DS</b> can be the lap line of a lap-loop stage. A sensor of a <b>Trackmate</b> can be a lap line, a start, a split or a finish. Neither has start lights or power per stage: the lights count down on the screen, and the car waits before the sensor. Set it on the page of the device, <b>Lanes and stages</b>.</li>
            <li><b>Show the start lights somewhere else too</b>: on free lamps of a Rally board, chosen where you choose the source. They only show.</li>
            <li><b>Keyboard backup</b>: F1 to F5 for stages 1 to 5. One key is every sensor of its stage in turn; it counts while the source fails, always, or never.</li>
            <li><b>Virtual hall</b>: imaginary cars on any stage, to try a rally night without hardware. A rally with even one stage on it never counts for a championship, a record or a personal best.</li>
          </ul>`
        },
        {
          id: 'hardware',
          title: 'Trackmate and DS Electronics',
          note: 'Stages timed by a lap counter',
          body: `<ul>
            <li>A lane of a <b>DS Electronics</b> box can time a <b>lap-loop</b> stage. The sensors of a <b>Trackmate</b> can also time a stage from a start to a finish, with splits. Neither has start lights or power per stage: use a Rally board for those.</li>
            <li><b>Standing start</b>: the lights count down on the screen and the car waits just before the sensor. Its first crossing is the start; before green it is a jump start. A <b>flying start</b> is a choice per stage.</li>
            <li><b>App Settings → Timing Hardware → Devices → Add a device</b>: choose the box and the port it is on. After that it connects by itself.</li>
            <li>Then say which lane is which stage, on the page of the device under <b>Lanes and stages</b>.</li>
            <li>The DS models are DS-030, DS-200, DS-200b, DS-300 and DS-300 RC. Check the speed and the other <b>serial settings</b> when nothing comes in. The DS-0045 can only be recorded, not used for timing. No DS has been tried on a real box in a rally yet: test yours first.</li>
            <li>Rally cars have no magnets, so reed switches do not see them.</li>
            <li>Only one program can use a port at a time. Close other timing software first.</li>
          </ul>`
        },
        {
          id: 'timingtable',
          title: 'What works on which timing hardware',
          note: 'A table: board, DS, Trackmate and keyboard',
          body: `${Limits.tableHtml()}<ul>
            <li><b>No relay:</b> the track always has power. At max time, after a jump start and at a hall stop, take the car off by hand.</li>
            <li>The <b>DS</b> has never been tried on a real box in a rally. Test yours before the night, and keep the backup keys ready: a quiet DS looks the same as a dead one.</li>
            <li>A DS has one timing bridge for all its lanes, and that is only a lap line. Two stages on one DS must both pass under it.</li>
            <li>A time from a key is as exact as your finger, and has the mark <b>M</b>. Your rulebook says whether it can be a record.</li>
            <li><b>What your timing does not do</b>, for your own stages: at the bottom of the <b>Timing Desk</b>, and in the check of a rally in <b>Rally Setup</b>.</li>
          </ul>`
        },
        ...WIRING,
        {
          id: 'settingsnavigation',
          title: 'Finding your App Settings',
          note: 'The Overview, and pages grouped by task',
          body: `<ul>
            <li>App Settings opens on the <b>Overview</b>: a tile for every page, saying how it stands. An amber dot asks for a look.</li>
            <li>The pages are in groups: <b>Look and feel</b>, <b>Rally night</b>, <b>Your data</b> and <b>This computer</b>.</li>
            <li><b>Search settings…</b> finds a setting by its name. Find (Ctrl K) does too.</li>
            <li>Settings save as you change them. The rules of a rally are not here: they are in its rulebook.</li>
            <li><b>Updates and help</b> has the version, a file for a bug report (<b>Diagnostics</b>) and the setup guide.</li>
          </ul>`
        },
        {
          id: 'transfer',
          title: 'Backups, export and import',
          note: 'Keep a safe copy, and share items',
          body: `<ul>
            <li><b>App Settings → Backups and storage → Backups</b> shows the last backup, the next one and <b>Your backups</b>. The app makes them by itself; choose how often and how many it keeps. It only clears backups that it made itself: those <i>by another installation</i> stay until you remove them in the folder.</li>
            <li><b>Back up now</b> takes a note, such as Before club night. Backups by hand are never removed. Keep the folder on another drive or a USB stick.</li>
            <li><b>Restore…</b> puts everything back as it was in that backup. It shows what is lost, and first saves what you have now.</li>
            <li><b>Export</b> makes a file of the items you tick, with what they use. <b>Import</b> marks every item <b>New</b> or <b>Already here</b>; for each you choose <b>Add a copy</b>, <b>Replace mine</b> or <b>Skip</b>.</li>
            <li>Content Packs and plugins are not in a backup: keep their files.</li>
          </ul>`
        },
        {
          id: 'sqlitestorage',
          title: 'Where your data is kept',
          note: 'One database on this computer',
          body: `<ul>
            <li>Everything is in one database file on this computer. Nothing goes to the internet.</li>
            <li><b>App Settings → Backups and storage → Database storage</b> shows where the file is and how much room it takes.</li>
            <li>Every accepted run is saved at once. If a save fails, Hall Control says so and tries again.</li>
            <li>Do not copy the file while the app is open. Make a backup instead.</li>
          </ul>`
        },
        {
          id: 'sqlitebackups',
          title: 'Restoring a backup',
          note: 'What happens, and what to do when it fails',
          body: `<ul>
            <li>Choose the backup under <b>App Settings → Backups and storage → Backups</b> and press <b>Restore…</b>. Read what you would lose first.</li>
            <li>The app closes and opens again with the data of the backup. What you had is kept as a safety backup, so you can go back.</li>
            <li>There must be room on the disk for both. If it fails, you can try again, or cancel and go on with the data you had.</li>
            <li>A backup can be a file or a whole folder. Keep a folder together: every file in it is needed.</li>
            <li>Do not restore while a rally is open.</li>
            <li>On a new computer: install the app, then restore your backup there.</li>
          </ul>`
        },
        {
          id: 'performance',
          title: 'Performance',
          note: 'Is the app slow? Measure it',
          body: `<ul>
            <li>Open <b>App Settings → Performance</b>. The report there shows, every second, whether the hall, Hall Control and every live screen keep up, and how busy the computer is. Green is good; orange and red are slow.</li>
            <li><b>Worst since the rally was opened</b> keeps the slowest moment of each screen, also when nobody was looking. Below it is one row for every 30 seconds.</li>
            <li>A live screen in a browser on another device is not measured: this app cannot see how that device draws.</li>
            <li><b>Copy report</b> puts it on the clipboard, to paste in a message. <b>Save diagnostics</b> writes the same report in its file.</li>
            <li>The timing does not depend on how smoothly the screen is drawn: a Rally board gives every crossing its own time.</li>
            <li>On a slow computer: choose <b>Depth</b> Flat under Display and units, and use fewer widgets in a layout.</li>
          </ul>`
        },
        {
          id: 'contentpacks',
          title: 'Content Packs',
          note: 'Share layouts, widgets and sounds',
          body: `<ul>
            <li>A <b>.slotforge-pack</b> is a collection of layouts, widgets, charts, audio sets or picture sets. It holds no program code.</li>
            <li><b>App Settings → Content Packs</b>: choose the file, look at who made it and what is in it, then install it. Nothing of yours changes.</li>
            <li><b>Add to my content</b> makes copies you can edit, in the usual editors. If you remove the pack later, those copies stay.</li>
            <li><b>Create and share</b> makes a pack of your own. Drivers, cars and results are never in it.</li>
          </ul>`
        },
        {
          id: 'plugindisplays',
          title: 'Plugins',
          note: 'Extra features you install yourself',
          body: `<ul>
            <li>A <b>.slotforge-plugin</b> is a program made by somebody else. It can do on your computer what you can do, so only start one you trust.</li>
            <li>Install it under <b>App Settings → Plugins</b>, then start it. It has its own settings, buttons and log there.</li>
            <li><b>Widgets:</b> in <b>Customization → Layout Editor</b>, add one from the Plugins folder: of a stage, or of the whole rally. It also shows on live screens. A clock in it moves twice a second.</li>
            <li><b>Pages and tools:</b> <b>Customization → Plugin Pages &amp; Tools</b>. A tool does not run while a rally is open.</li>
            <li><b>Rules:</b> off until you choose the plugin in <b>Rally Setup → Rulebooks</b>, under Penalties or Championship. The run then shows its seconds, max time, DNF or points with the reason and the plugin's name. Take one off in the run review, under Time penalty, and points under Results → Championship.</li>
            <li>The rules are kept with the rulebook. Without the plugin the results stay as they are, and the final check says so.</li>
            <li>A plugin never gets photos, notes or passwords, and it cannot change a measured time.</li>
            <li>A plugin or pack made for another version of the app is refused, with a message.</li>
            <li>Do not try a new plugin on a rally night.</li>
          </ul>`
        },
        {
          id: 'livescreens',
          title: 'Live Screens',
          note: 'TVs, stage-side clocks and phones',
          body: `<ul>
            <li><b>LIVE SCREENS</b> in the main bar counts what follows the rally (<i>3 + 7</i>: three screens, seven phones) and opens the page. A screen only shows; it never changes the rally.</li>
            <li><b>Add a screen</b>: a window on a monitor or TV, or a page in the browser of another device. <b>Identify all</b> puts a big number on every monitor for three seconds.</li>
            <li>Pick the <b>Layout</b>: <b>Hall Overview TV</b> for everybody, <b>Stage-side Clock</b> beside a stage. A layout for one stage also needs its <b>Stage</b>.</li>
            <li>A <b>Playlist</b> lets layouts take turns, each for its own number of seconds. <b>Show a finish at once</b> jumps to the result of a run and back. <b>Between cars</b> says what a stage-side screen shows while it waits.</li>
            <li><b>Home for the audience</b> goes along with the rally: before the start its name and a countdown, during the rally who is on every stage now and next with the standings, at the end the podium. <b>Home during the rally</b>, under <b>Only if you need it</b>, keeps it at the name.</li>
            <li>The screens are kept with the event and open with it. A monitor that is gone: the screen waits, the <b>Sharing</b> light turns amber, and it opens by itself when the monitor is back.</li>
            <li><b>Esc</b> on a full screen makes it a window. <b>F11</b> or a double click fills it again.</li>
            <li>Change what a layout shows in <b>Customization → Layout Editor</b>.</li>
          </ul>`
        },
        {
          id: 'network',
          title: 'Phones and browsers',
          note: 'Share the rally on your own Wi-Fi',
          body: `<ul>
            <li>In <b>Live Screens</b>, open <b>Phones on the network</b> and switch on <b>Share on my network</b>. The same switch is in <b>App Settings → Share the rally</b>.</li>
            <li>Scan the QR code with a phone on the same Wi-Fi, or type the address in its browser. There is no app to install. <b>Show the QR on Screen</b> puts the code on the TV.</li>
            <li>The first time, Windows asks if the app may use the network: allow it on private networks. On a Mac, choose Allow.</li>
            <li>A TV or tablet with a browser can be a real screen: <b>Add a screen</b>, choose the browser, and open its address there once.</li>
            <li>Every page for phones has its own switch. <b>Racing rules</b> is off until you switch it on.</li>
            <li>The connection is not encrypted. Use your own Wi-Fi, not a public network.</li>
          </ul>`
        },
        {
          id: 'phonepages',
          title: 'What phones can follow',
          note: 'My car, the hall, the standings and more',
          body: `<ul>
            <li><b>My car</b>: pick your car once and the phone remembers it. It shows your times, your place and your next stage. <b>Buzz when my car is called</b> works on phones that can buzz, while the page is open.</li>
            <li>There is no login. A phone can follow <b>any car</b>, so everyone on the Wi-Fi can see the times and places of every car.</li>
            <li><b>Hall overview</b> shows every stage live. <b>A stage</b> is the clock of one stage. <b>Who's next</b> shows who drives now and who is next.</li>
            <li><b>Standings</b>, <b>Stage matrix</b> and <b>Results</b> show the times. They stay provisional until the Final check is done.</li>
            <li>Phones only show. The one page that changes something is <b>Director</b>, and it needs a password.</li>
            <li>Fuel, tyres, damage and the weather are not on the phone pages. Only <b>My car</b> can show the service card and what the game systems did, when you switch that on: see <b>Racers choose on their phone</b>.</li>
          </ul>`
        },
        {
          id: 'directorphone',
          title: 'The Director on a phone',
          note: 'Run a stage from where you stand',
          body: `<ul>
            <li>Set a <b>Director password</b> in <b>Live Screens → Phones on the network</b>. Without a password the page is closed.</li>
            <li><b>Pair a phone</b> shows a QR code that logs one phone in, so nobody has to type the password.</li>
            <li>The page has a pad per stage: call a car, start, stop, give the maximum time or a re-run. <b>Correct</b> changes the last result: a penalty or a typed time.</li>
            <li>Service cards that racers sent wait below the stage: <b>Accept</b> or <b>Refuse</b>. Did the racer send another card meanwhile? Then the phone says so and you look again.</li>
            <li>Has the stage moved on since you looked? Then the phone says so and does nothing. Look again, then press.</li>
            <li>Everything a phone changed stands in the audit trail as <b>Director (phone)</b>.</li>
            <li>Whoever has the password can run the stages. Change it after the night if you shared it.</li>
          </ul>`
        }
      ]
    ]
  ];

  const folders = () => SECTIONS.reduce<SF.HelpFolder[]>((all, [, list]) => all.concat(list), []);
  let guide;
  // (2.4.0, "Help Desk") what you read lately and the settings that match a search come from the app (HelpDesk, SettingsIndex) when it runs
  const desk = () => (typeof HelpDesk !== 'undefined' ? HelpDesk : null);
  const view = () =>
    (guide ||= (typeof module !== 'undefined' ? require!('./helpview.js') : HelpView).create({
      folders,
      WELCOME,
      tones: SYSTEM_TONE,
      recent: () => (desk() ? desk()!.recent() : []),
      read: (id: string) => desk() && desk()!.read(id),
      settings: (q: string) => (desk() ? desk()!.settings(q) : [])
    }));
  const html = () => view().html();
  const render = (box: HTMLElement, options: unknown) => view().render(box, options);
  return { html, render, folders, SECTIONS, WELCOME, view, tones: SYSTEM_TONE };
})();
if (typeof module !== 'undefined') module.exports = Help;
