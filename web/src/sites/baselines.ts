import { fixture, press, sees, type } from './template'

const radioConfirmation = sees('#confirmation', 'You are booked for the 6 p.m. tour.')
export const radio = fixture({
  id: 'radio-station', title: 'Wren Community Radio', service: 'Wren Community Radio',
  heading: 'Visit the broadcast studio',
  summary: 'See where the evening shows are recorded, then try cueing a track on the practice desk.',
  details: 'The tour takes 30 minutes. Meet at the red door, on the east side of the old water tower.',
  theme: { ink: '#38234c', accent: '#e9bbed', paper: '#f9effc',
    art: '<rect x="31" y="38" width="91" height="50" rx="8"/><circle cx="61" cy="63" r="13"/><path d="M89 54h16m-16 11h16m-16 11h16M49 38l47-19"/>' },
  content: `    <h2>Weeknight studio tour</h2>
    <form data-confirm="You are booked for the 6 p.m. tour.">
      <label for="guest">Guest name</label><input id="guest" required>
      <button id="tour-signup">Book 6 p.m. tour</button><p id="confirmation" role="status"></p>
    </form>`,
  steps: [type('#guest', 'Jo Parker'), press('#tour-signup', radioConfirmation)],
  success: radioConfirmation, seeded: [],
})

const ceramicsConfirmation = sees('#confirmation', 'You are on the Saturday glazing list.')
export const ceramics = fixture({
  id: 'ceramics', title: 'Bricklane Clay Studio', service: 'Bricklane Clay Studio',
  heading: 'Join an open glazing session',
  summary: 'Bring bisque-fired work and sample our food-safe glazes. Volunteers will fire the pieces after the session.',
  details: 'Saturday from 2–4 p.m. Aprons are available to borrow. Pick up finished work the following weekend.',
  theme: { ink: '#4d2c21', accent: '#efc2ab', paper: '#fcf2ed',
    art: '<path d="M58 25h34m-30 0v17c-1 9-20 14-20 29 0 13 10 21 22 21h22c12 0 22-8 22-21 0-15-19-20-20-29V25M44 64h62M44 80h62"/>' },
  content: `    <h2>Saturday glazing list</h2>
    <form data-confirm="You are on the Saturday glazing list.">
      <label for="glazing-name">Name</label><input id="glazing-name" required>
      <label><input type="checkbox" id="bisque" required> My pieces are bisque-fired.</label>
      <button id="glaze-join">Join Saturday list</button><p id="confirmation" role="status"></p>
    </form>`,
  steps: [
    type('#glazing-name', 'Mina Reyes'),
    press('#bisque', { kind: 'checked', selector: '#bisque', equals: true }, 'space'),
    press('#glaze-join', ceramicsConfirmation),
  ],
  success: ceramicsConfirmation, seeded: [],
})
