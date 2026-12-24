import { fixture, press, sees, type } from './template'

const confirmation = sees('#confirmation', 'Ocean Lab: project.pdf received.')

export const scienceFair = fixture({
  id: 'science-fair', title: 'Cedar Valley Science Fair', service: 'Cedar Valley STEM Council',
  heading: 'Enter the student science fair',
  summary: 'Reserve a judging slot and send your one-page project summary for the spring fair.',
  details: 'Entries close March 12 at 5 p.m. The PDF must be under 5 MB. Check in at the West Hall entrance from 8:30 a.m. on fair day.',
  theme: { ink: '#163350', accent: '#abe2d5', paper: '#eef7f5',
    art: '<path d="M62 23h26m-21 0v29L42 83q-5 11 8 11h50q13 0 8-11L83 52V23M51 75h48"/><circle cx="82" cy="68" r="4"/><circle cx="73" cy="84" r="3"/><path d="M30 47h10m-5-5v10m75-17h12m-6-6v12"/>' },
  content: `    <h2>Project registration</h2>
    <form id="entry">
      <label for="team">Team or project name</label>
      <input id="team" name="team" autocomplete="off" required>
      <p id="guidance">Choose a PDF project summary.</p>
      <div class="drop" id="upload" aria-describedby="guidance">Choose project PDF</div>
      <input id="project" type="file" accept="application/pdf,.pdf" hidden aria-label="Project PDF">
      <p id="filename" role="status">No file selected.</p>
      <button id="send" type="submit">Submit entry</button>
      <p id="confirmation" role="status"></p>
    </form>`,
  script: `const upload = document.getElementById('project');
document.getElementById('upload').addEventListener('click', () => upload.click());
upload.addEventListener('change', () => {
  document.getElementById('filename').textContent = upload.files[0]?.name ?? 'No file selected.';
});
document.getElementById('entry').addEventListener('submit', (event) => {
  event.preventDefault();
  const project = upload.files[0];
  document.getElementById('confirmation').textContent = project
    ? document.getElementById('team').value + ': ' + project.name + ' received.'
    : 'Choose a project PDF before submitting.';
});`,
  steps: [
    type('#team', 'Ocean Lab'),
    { selector: '#upload', action: 'upload', value: 'project.pdf', success: { kind: 'file', selector: '#project', equals: 'project.pdf' } },
    press('#send', confirmation),
  ],
  success: confirmation,
  seeded: [{ kind: 'click-only-upload', selector: '#upload' }],
})
