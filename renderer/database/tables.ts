// database: the tables in the forms: the pieces of a track, the drivers of a team
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const calcRows = (pieces: { count: SF.Num; mm: SF.Num }[]) =>
  pieces
    .map(
      (
        p: { count: SF.Num; mm: SF.Num },
        i: number
      ) => `<div class="calcrow"><input type="number" min="0" step="1" class="calc-count" data-i="${i}" value="${esc(p.count)}" aria-label="Number of pieces"> &times;
  <input type="number" min="0" step="any" class="calc-mm" data-i="${i}" value="${esc(Speed.smallTyped(p.mm, dUnit()))}" aria-label="Length of one piece in ${dUnit() === 'ft' ? 'inches' : 'millimetres'}"> ${dUnit() === 'ft' ? 'in' : 'mm'} <button type="button" class="btn" data-calcdel="${i}">Remove</button></div>`
    )
    .join('');
const calcHtml = (
  pieces: { count: SF.Num; mm: SF.Num }[]
) => `<p class="muted">Number of pieces &times; length of one piece. Add a row for every kind of piece.</p><div id="calc-rows">${calcRows(pieces)}</div>
  <div class="row"><button type="button" class="btn" data-calcadd="1">Add another piece type</button> <strong id="calc-total">${Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit())}</strong>
  <button type="button" class="btn primary" data-calcuse="1">Use this length</button></div>`;

// the drivers of a team (field type 'members'): in the order they take their turn, with a list to add one more from
const memRows = (ids: string[], all: SF.Driver[]) => `<ol class="memlist">${
  ids.length
    ? ids
        .map((id: string, i: number) => {
          const d = all.find((x: SF.Driver) => x.id === id);
          return `<li><span class="memname">${esc(d ? titleOf('drivers', d) : '(deleted)')}</span> <button type="button" class="btn" data-memup="${i}" aria-label="Move up"${i ? '' : ' disabled'}>&uarr;</button><button type="button" class="btn" data-memdown="${i}" aria-label="Move down"${i < ids.length - 1 ? '' : ' disabled'}>&darr;</button><button type="button" class="btn danger" data-memdel="${i}">Remove</button></li>`;
        })
        .join('')
    : '<li class="muted">No drivers in this team yet.</li>'
}</ol>
  <div class="row"><select id="mem-pick" aria-label="Driver to add"><option value="">${all.some((d: SF.Driver) => !ids.includes(d.id)) ? 'Choose a driver…' : 'Every driver is in the team'}</option>${all
    .filter((d: SF.Driver) => !ids.includes(d.id))
    .map((d: SF.Driver) => `<option value="${esc(d.id)}">${esc(titleOf('drivers', d))}</option>`)
    .join('')}</select> <button type="button" class="btn" data-memadd="1">Add to the team</button></div>`;
