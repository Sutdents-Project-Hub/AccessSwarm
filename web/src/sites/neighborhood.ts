import { fixture, press, sees, type } from './template'

const trailConfirmation = sees('#confirmation', 'Creek Loop map selected.')
export const trails = fixture({
  id: 'trail-map', title: 'Hawthorn Trail Maps', service: 'Hawthorn Nature Reserve',
  heading: 'Choose a walking route',
  summary: 'Pick a trail guide for a short visit. The reserve has three routes starting at the same kiosk.',
  details: 'The Creek Loop surface is packed gravel. It can flood after heavy rain. Check the closure board at the entrance.',
  theme: { ink: '#173e28', accent: '#9bd4b2', paper: '#edf8f0',
    art: '<path d="M28 88c27-1 18-29 50-31s24-22 43-37M45 54V27m-13 22 13-26 12 26zm63 32V65m-11 12 11-18 13 18z"/>' },
  content: `    <h2>Creek Loop</h2>
    <figure style="margin:0">
      <img id="route-map" width="208" height="70"
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='208' height='70'%3E%3Crect width='208' height='70' rx='8' fill='%23d5ebe1'/%3E%3Cpath d='M24 57C12 12 183 5 184 30S102 55 24 57Z' fill='none' stroke='%23173e28' stroke-width='4'/%3E%3Ccircle cx='24' cy='57' r='6' fill='%23a24327'/%3E%3C/svg%3E">
      <figcaption>Loop starts at the south kiosk, follows the creek and returns on the ridge path.</figcaption>
    </figure>
    <form data-confirm="Creek Loop map selected."><button id="map-choice">Choose Creek Loop</button><p id="confirmation" role="status"></p></form>`,
  steps: [press('#map-choice', trailConfirmation)],
  success: trailConfirmation,
  seeded: [{ kind: 'missing-alt', selector: '#route-map' }],
})

const marketConfirmation = sees('#confirmation', 'Harvest box reserved for Friday pickup.')
export const market = fixture({
  id: 'food-market', title: 'Maple Street Food Co-op', service: 'Maple Street Food Co-op',
  heading: 'Reserve a harvest box',
  summary: 'This week’s small box includes carrots, winter greens, apples and a bunch of herbs.',
  details: 'Pickups are Friday 4–7 p.m. at the back entrance. Bring a tote or borrow a returnable crate.',
  theme: { ink: '#492719', accent: '#f3b6a3', paper: '#fff2e9',
    art: '<path d="M26 48h98l-12 40H38zm22 0 8-17m40 17-8-17M53 62v12m22-12v12m22-12v12m-31-29q8-25 18 0"/>' },
  content: `    <h2>Friday harvest box</h2>
    <p id="pickup-window" style="color:#a3a3a3">Collection opens at 4 p.m. · $15 due at pickup.</p>
    <form data-confirm="Harvest box reserved for Friday pickup.">
      <label for="market-name">Name on the reservation</label><input id="market-name" required>
      <button id="market-submit">Reserve a box</button><p id="confirmation" role="status"></p>
    </form>`,
  steps: [type('#market-name', 'Alex Chen'), press('#market-submit', marketConfirmation)],
  success: marketConfirmation,
  seeded: [{ kind: 'low-contrast', selector: '#pickup-window' }],
})

const trainConfirmation = sees('#confirmation', 'North Pier timetable selected.')
export const transit = fixture({
  id: 'ferry', title: 'Seabright Ferry Timetable', service: 'Seabright Water Transit',
  heading: 'Plan a ferry crossing',
  summary: 'Check the departure board for weekday service across the inner harbor.',
  details: 'Standard travel time is 18 minutes. Wheelchair boarding is available at both floating piers.',
  theme: { ink: '#12384e', accent: '#aee3f4', paper: '#eef8fe',
    art: '<path d="M17 80q11-11 22 0t22 0 22 0 22 0 22 0M31 62l13 11h59l15-23H34zm19-12V33h51v17M57 33V21h27v12m-21 10h9m11 0h9"/>' },
  content: `    <h2>North Pier weekday service</h2>
    <p id="last-boarding" style="font-size:9px">Boarding closes three minutes before departure.</p>
    <table><thead><tr><th scope="col">Departure</th><th scope="col">Arrival</th></tr></thead>
    <tbody><tr><td>7:20 a.m.</td><td>7:38 a.m.</td></tr><tr><td>7:50 a.m.</td><td>8:08 a.m.</td></tr></tbody></table>
    <form data-confirm="North Pier timetable selected."><button id="timetable">Select this timetable</button><p id="confirmation" role="status"></p></form>`,
  steps: [press('#timetable', trainConfirmation)], success: trainConfirmation,
  seeded: [{ kind: 'very-small-text', selector: '#last-boarding' }],
})

const repairConfirmation = sees('#confirmation', 'Spot saved for the 1 p.m. repair session.')
export const repairCafe = fixture({
  id: 'repair-cafe', title: 'West End Repair Café', service: 'West End Repair Café',
  heading: 'Bring an item for repair',
  summary: 'Book a table with a volunteer to diagnose a small appliance, mend clothing or repair a toy.',
  details: 'Bring any fasteners, leads or spare parts that came with the item. We cannot service damaged lithium batteries.',
  theme: { ink: '#56371b', accent: '#f4d791', paper: '#fffae9',
    art: '<path d="M93 25a18 18 0 0 1 23 9l-11 11-13-3-21 21 3 11-12 12-14-4-4-14 12-12 10 3 20-20zM31 33l45 45m-47-47 7-7 8 6-6 7z"/>' },
  content: `    <h2>Repair session registration</h2>
    <form data-confirm="Spot saved for the 1 p.m. repair session.">
      <label for="item">Item to repair</label><input id="item" required aria-describedby="repair-error">
      <p id="repair-error" class="error-message" style="color:#8c291d"></p>
      <button id="repair-save">Save my spot</button><p id="confirmation" role="status"></p>
    </form>`,
  script: `const item = document.getElementById('item');
const error = document.getElementById('repair-error');
item.addEventListener('invalid', () => { error.textContent = 'Enter the name of the item.'; });
item.addEventListener('input', () => { error.textContent = ''; });`,
  steps: [
    press('#repair-save', sees('#repair-error', 'Enter the name of the item.')),
    type('#item', 'Kitchen scale'),
    press('#repair-save', repairConfirmation),
  ],
  success: repairConfirmation,
  seeded: [{ kind: 'silent-error', selector: '#repair-error' }],
})

const orchardConfirmation = sees('#confirmation', 'Two places reserved for Sunday.')
export const orchard = fixture({
  id: 'orchard', title: 'Stonebridge Orchard Walks', service: 'Stonebridge Orchard Trust',
  heading: 'Book an orchard walk',
  summary: 'Join a volunteer grower for a 45-minute walk through the heritage apple trees and pollinator strip.',
  details: 'Meet at the timber shelter by the gate. The north loop has uneven ground. Paths may be muddy after rain.',
  theme: { ink: '#4e2c27', accent: '#f6c5aa', paper: '#fff2e9',
    art: '<path d="M73 89V65m-20 24h41M49 62q-13-6-6-19 1-16 15-14 8-15 22-6 17-3 22 11 13 4 12 16-2 17-20 15H57z"/><circle cx="62" cy="45" r="4"/><circle cx="87" cy="40" r="4"/><circle cx="94" cy="54" r="4"/>' },
  content: `    <h2>Sunday at 10 a.m.</h2>
    <form id="orchard-form">
      <label for="party">Number of walkers</label><select id="party"><option>One</option><option>Two</option><option>Three</option></select>
      <button id="walk-book" style="outline:none;box-shadow:none">Reserve places</button><p id="confirmation" role="status"></p>
    </form>`,
  script: `document.getElementById('orchard-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const party = document.getElementById('party').value;
  document.getElementById('confirmation').textContent = party + (party === 'One' ? ' place' : ' places') + ' reserved for Sunday.';
});`,
  steps: [
    { selector: '#party', action: 'select', value: 'Two', success: { kind: 'value', selector: '#party', equals: 'Two' } },
    press('#walk-book', orchardConfirmation),
  ],
  success: orchardConfirmation,
  seeded: [{ kind: 'removed-focus-ring', selector: '#walk-book' }],
})
