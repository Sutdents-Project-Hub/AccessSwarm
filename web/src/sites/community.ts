import { fixture, press, sees, type } from './template'

const storeConfirmation = sees('#confirmation', 'Canvas tote added to your pickup order.')
export const store = fixture({
  id: 'club-store', title: 'Hillcrest Hiking Club Shop', service: 'Hillcrest Hiking Club',
  heading: 'Reserve club gear for pickup',
  summary: 'Stock is kept on campus and collected during the club office’s open hours. Proceeds support trail maintenance.',
  details: 'Collect within seven days from room H112. Bring the order confirmation. Unsold stock goes to the next monthly swap.',
  theme: { ink: '#4b3016', accent: '#f5cd85', paper: '#fff5e3',
    art: '<path d="M34 56l19-29 18 24 13-16 32 44H32l16-23m-25 38h104M72 69l12-12m-12 12 13-2"/>' },
  content: `    <h2>Canvas trail tote</h2><p>Heavy cotton, 13 L. $12 due at collection.</p>
    <div id="shop-options" class="action" aria-expanded="false" aria-controls="products">Open product options</div>
    <form id="products" data-confirm="Canvas tote added to your pickup order." hidden>
      <label for="tote">Color</label><select id="tote"><option>Fern green</option><option>Clay</option></select>
      <button id="add">Reserve tote</button>
    </form><p id="confirmation" role="status"></p>`,
  script: `const menu = document.getElementById('shop-options');
menu.addEventListener('click', () => {
  const products = document.getElementById('products');
  products.hidden = !products.hidden;
  menu.setAttribute('aria-expanded', String(!products.hidden));
});`,
  steps: [
    press('#shop-options', { kind: 'attribute', selector: '#shop-options', name: 'aria-expanded', equals: 'true' }, 'space'),
    press('#add', storeConfirmation),
  ],
  success: storeConfirmation,
  seeded: [{ kind: 'unreachable-menu', selector: '#shop-options' }],
})

const scheduleConfirmation = sees('#confirmation', 'Saved schedule: Ground-floor tour, Exhibit setup.')
export const schedule = fixture({
  id: 'schedule', title: 'Foundry Open House', service: 'Foundry Arts Center',
  heading: 'Plan your open house',
  summary: 'Put the sessions in the order you would like to attend. Save the itinerary before arrival.',
  details: 'Doors open at 11 a.m. It takes about 10 minutes to walk between the studio annex and the main gallery.',
  theme: { ink: '#38265f', accent: '#d8c9fb', paper: '#f4effd',
    art: '<rect x="31" y="26" width="89" height="65" rx="7"/><path d="M31 45h89M52 19v14m46-14v14M53 64h10m12 0h10m12 0h7M53 78h10m12 0h10"/>' },
  content: `    <h2>Your sessions</h2><p>Choose the order for the first hour.</p>
    <form id="itinerary">
      <ol id="sessions">
        <li id="setup" draggable="true"><span>Exhibit setup</span> · 11 a.m. <button type="button" aria-label="Move exhibit setup">Move</button></li>
        <li id="tour" draggable="true"><span>Ground-floor tour</span> · 11:30 a.m. <button type="button" id="move-tour" aria-label="Move ground-floor tour">Move</button></li>
      </ol>
      <p role="status" id="rank"></p>
      <button id="save-plan">Save itinerary</button><p id="confirmation" role="status"></p>
    </form>`,
  script: `const sessions = document.getElementById('sessions');
let dragged;
sessions.addEventListener('dragstart', (event) => { dragged = event.target.closest('li'); });
sessions.addEventListener('dragover', (event) => event.preventDefault());
sessions.addEventListener('drop', (event) => {
  const at = event.target.closest('li');
  if (at && dragged && at !== dragged) at.before(dragged);
});
document.getElementById('itinerary').addEventListener('submit', (event) => {
  event.preventDefault();
  document.getElementById('confirmation').textContent = 'Saved schedule: '
    + Array.from(sessions.children, (row) => row.querySelector('span').textContent).join(', ') + '.';
});`,
  steps: [
    press('#move-tour', { kind: 'before', selector: '#tour', other: '#setup' }, 'arrow-up'),
    press('#save-plan', scheduleConfirmation),
  ],
  success: scheduleConfirmation,
  seeded: [{ kind: 'drag-only-ordering', selector: '#move-tour' }],
})

const volunteerConfirmation = sees('#confirmation', 'Saturday 9 a.m. pantry shift reserved.')
export const volunteer = fixture({
  id: 'volunteer', title: 'Goodside Pantry Volunteer Board', service: 'Goodside Food Pantry',
  heading: 'Sign up for a pantry shift',
  summary: 'Help sort donations and assemble grocery boxes at the Saturday distribution.',
  details: 'Shifts last two hours. Enter at the loading gate on Grove Lane. Gloves and training are provided.',
  theme: { ink: '#244626', accent: '#bddaaa', paper: '#eff8ed',
    art: '<path d="M46 54h58l-6 36H52zm9 0 9-15m31 15-9-15m-11 15V32m0 10c-18 0-23-10-24-16 14-2 23 3 24 16zm0 0c18 0 23-10 24-16-14-2-23 3-24 16zM61 66v12m14-12v12m14-12v12"/>' },
  content: `    <h2>Saturday shifts</h2>
    <table><thead><tr><th scope="col">Shift</th><th scope="col">Availability</th></tr></thead>
    <tbody><tr><td>9 a.m. · Box packing</td><td><span class="status" id="shift-status" title="Open"></span></td></tr><tr><td>11 a.m. · Distribution</td><td>Full</td></tr></tbody></table>
    <form data-confirm="Saturday 9 a.m. pantry shift reserved.">
      <label for="volunteer-name">Preferred name</label><input id="volunteer-name" required>
      <button id="volunteer-save">Reserve 9 a.m. shift</button><p id="confirmation" role="status"></p>
    </form>`,
  steps: [type('#volunteer-name', 'Sam Rivera'), press('#volunteer-save', volunteerConfirmation)],
  success: volunteerConfirmation,
  seeded: [{ kind: 'colour-only-status', selector: '#shift-status' }],
})
