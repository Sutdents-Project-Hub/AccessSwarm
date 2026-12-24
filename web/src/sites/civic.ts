import { fixture, press, sees, type } from './template'

const libraryConfirmation = sees('#confirmation', 'Window desk reserved for 2 p.m.')
export const library = fixture({
  id: 'library', title: 'Juniper Library Rooms', service: 'Juniper Public Library',
  heading: 'Reserve a study desk',
  summary: 'Book a quiet workspace in the second-floor reading room. Desks have a power outlet and a task lamp.',
  details: 'Reservations last 90 minutes. Bring your library card and check in at the information desk within 10 minutes.',
  theme: { ink: '#4c3024', accent: '#ead59c', paper: '#fbf6e9',
    art: '<path d="M75 38c-11-13-30-16-52-12v55c23-3 41 0 52 10 11-10 29-13 52-10V26c-22-4-41-1-52 12v53M36 46l25 3m-25 12 25 3m29-15 24-3m-24 18 24-3"/>' },
  content: `    <h2>Choose a workspace</h2>
    <form data-confirm="Window desk reserved for 2 p.m.">
      <label for="desk">Desk location</label>
      <div id="desk" role="combobox" tabindex="-1" aria-labelledby="desk-label" aria-expanded="false" aria-controls="desk-list">
        <span id="desk-label">Desk preference</span>: <span id="desk-value">No preference</span>
      </div>
      <div id="desk-list" role="listbox" aria-label="Available desks" hidden><div id="window-option" role="option" aria-selected="false" tabindex="0">Window desk</div></div>
      <label for="slot">Arrival time</label><select id="slot"><option>2 p.m.</option><option>3:30 p.m.</option></select>
      <button id="reserve" type="submit">Reserve desk</button><p id="confirmation" role="status"></p>
    </form>`,
  script: `const desk = document.getElementById('desk');
const option = document.getElementById('window-option');
desk.addEventListener('click', () => {
  document.getElementById('desk-list').hidden = false;
  desk.setAttribute('aria-expanded', 'true');
  option.focus();
});
function chooseDesk() {
  document.getElementById('desk-value').textContent = 'Window desk';
  option.setAttribute('aria-selected', 'true');
  document.getElementById('desk-list').hidden = true;
  desk.setAttribute('aria-expanded', 'false');
  desk.focus();
}
option.addEventListener('keydown', (event) => { if (event.key === 'Enter') chooseDesk(); });
option.addEventListener('click', chooseDesk);
document.querySelector('form').addEventListener('submit', () => {
  document.getElementById('confirmation').textContent = option.getAttribute('aria-selected') === 'true'
    ? document.getElementById('desk-value').textContent + ' reserved for ' + document.getElementById('slot').value + '.'
    : 'Select a desk preference first.';
});`,
  steps: [
    press('#desk', { kind: 'attribute', selector: '#desk', name: 'aria-expanded', equals: 'true' }),
    press('#window-option', sees('#desk-value', 'Window desk')),
    press('#reserve', libraryConfirmation),
  ],
  success: libraryConfirmation,
  seeded: [{ kind: 'custom-select', selector: '#desk' }],
})

const cityConfirmation = sees('#confirmation', 'Report received. Reference ST-204.')
export const city = fixture({
  id: 'city-form', title: 'Lakepoint Street Services', service: 'City of Lakepoint',
  heading: 'Report a damaged street sign',
  summary: 'Tell the street maintenance team where a sign has been knocked down, faded or turned.',
  details: 'This form handles maintenance requests. For immediate road hazards, use your city’s urgent reporting line. Crews review ordinary requests each working day.',
  theme: { ink: '#163c35', accent: '#bbdf91', paper: '#f2f8e8',
    art: '<path d="M74 21v72m-32 0h64M49 30h57l16 13-16 13H49zm-6 33h54v16H43L29 71z"/>' },
  content: `    <h2>Street sign details</h2>
    <form data-confirm="Report received. Reference ST-204.">
      <input id="cross-street" name="nearest-intersection" required>
      <label for="report">What needs attention?</label>
      <textarea id="report" required rows="2"></textarea>
      <button id="file-report">Send maintenance report</button><p id="confirmation" role="status"></p>
    </form>`,
  steps: [type('#cross-street', 'Oak Avenue and 4th Street'), type('#report', 'The northbound street name sign is leaning.'), press('#file-report', cityConfirmation)],
  success: cityConfirmation,
  seeded: [{ kind: 'missing-label', selector: '#cross-street' }],
})

const clinicConfirmation = sees('#confirmation', 'Request received for a 10:20 a.m. appointment.')
export const clinic = fixture({
  id: 'clinic', title: 'Harbour Community Clinic', service: 'Harbour Community Clinic',
  heading: 'Request an appointment',
  summary: 'Choose when you can attend a new-patient intake. A receptionist will confirm the date.',
  details: 'The entrance on Wharf Street is step-free. Bring a medication list if available. We offer interpretation by prior request.',
  theme: { ink: '#50253c', accent: '#f4c4d4', paper: '#fdf0f5',
    art: '<path d="M29 31h92v59H29zM58 31V20h34v11M69 48h12v13h13v12H81v11H69V73H56V61h13z"/>' },
  content: `    <h2>New-patient appointment</h2>
    <button id="show-policy" type="button">Read booking policy</button>
    <dialog id="policy" aria-labelledby="policy-title">
      <h2 id="policy-title">Booking policy</h2><p>Bring an ID and arrive 10 minutes early. The request is provisional until our team confirms by phone.</p>
      <button id="policy-note" type="button">I’ve read the policy</button>
    </dialog>
    <form data-confirm="Request received for a 10:20 a.m. appointment.">
      <label for="clinic-slot">Preferred arrival</label>
      <select id="clinic-slot"><option>10:20 a.m.</option><option>1:10 p.m.</option></select>
      <button id="request">Request appointment</button><p id="confirmation" role="status"></p>
    </form>`,
  script: `const policy = document.getElementById('policy');
document.getElementById('show-policy').addEventListener('click', () => policy.showModal());
policy.addEventListener('cancel', (event) => event.preventDefault());
document.getElementById('policy-note').addEventListener('click', (event) => {
  if (event.detail > 0) policy.close();
});`,
  steps: [
    press('#show-policy', { kind: 'focus', selector: '#policy-note' }),
    press('#policy-note', { kind: 'focus', selector: '#show-policy' }, 'escape'),
    press('#request', clinicConfirmation),
  ],
  success: clinicConfirmation,
  seeded: [{ kind: 'focus-trap', selector: '#policy-note' }],
})
