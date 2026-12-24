import { siteSchema } from '../engine/contracts'
import type { Predicate, Site, Step } from '../engine/contracts'

interface Theme {
  ink: string
  accent: string
  paper: string
  art: string
}

interface Fixture {
  id: string
  title: string
  service: string
  heading: string
  summary: string
  details: string
  theme: Theme
  content: string
  script?: string
  steps: Step[]
  success: Predicate
  seeded: Site['seeded']
}

export const sees = (selector: string, includes: string): Predicate => ({ kind: 'text', selector, includes })
export const press = (selector: string, success: Predicate, action: Step['action'] = 'enter'): Step =>
  ({ selector, action, success })
export const type = (selector: string, value: string): Step => ({
  selector, value, action: 'type', success: { kind: 'value', selector, equals: value },
})

export function fixture(input: Fixture): Site {
  const { ink, accent, paper, art } = input.theme
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${input.title}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:${paper};color:${ink};font:16px/1.5 system-ui,sans-serif}
header,footer{padding:1rem max(1.25rem,calc((100% - 740px)/2));background:${ink};color:white}
header a,footer a{color:inherit}
header strong{letter-spacing:.045em} nav{margin-top:.35rem}
main{max-width:740px;margin:auto;padding:1.5rem 1.25rem 2rem}
.hero{display:grid;grid-template-columns:minmax(0,1fr) 155px;gap:1.25rem;align-items:center}
@media(max-width:510px){.hero{grid-template-columns:1fr 85px}}
h1,h2{line-height:1.12;margin:.35rem 0 .75rem} h1{font-size:clamp(1.8rem,5vw,2.75rem)}
h2{font-size:1.25rem}
p{margin:.45rem 0 1rem} a{color:${ink}}
.panel{background:white;border:1px solid ${ink}30;border-radius:12px;padding:1.1rem;margin:1rem 0}
label{display:block;font-weight:650;margin:.5rem 0 .2rem}
input,select,button,textarea{color:inherit;font:inherit}
input:not([type=checkbox],[type=radio],[type=file]),select,textarea{width:min(100%,24rem);border:1px solid #6c7380;border-radius:6px;padding:.45rem .65rem;display:block}
button,.action{border:1px solid ${ink};border-radius:7px;background:${ink};color:white;padding:.55rem .9rem;margin:.45rem 0;cursor:pointer}
:focus{outline:3px solid #084f9a;outline-offset:3px}
header :focus,footer :focus,.action:focus,button:focus{outline-color:#176cc9}
.drop{display:block;border:2px dashed ${ink};background:${paper};padding:.8rem;border-radius:8px;cursor:pointer;max-width:26rem}
.note{border-left:4px solid ${accent};padding-left:.8rem}
.status::before{display:inline-block;content:'';background:${accent};width:.7em;height:.7em;border-radius:50%;margin-right:.4em}
table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:.35rem .5rem;border-bottom:1px solid #c9ccd1}
dialog{color:${ink};border:2px solid ${ink};border-radius:12px;padding:1.2rem;max-width:min(360px,90vw)}
dialog::backdrop{background:#17213399}
</style>
</head>
<body>
<header><strong>${input.service}</strong><nav aria-label="Service"><a id="service-details" href="#details">Service details</a></nav></header>
<main id="main">
  <div class="hero">
    <div><h1>${input.heading}</h1><p>${input.summary}</p></div>
    <svg viewBox="0 0 150 110" aria-hidden="true" focusable="false">
      <rect width="150" height="110" rx="15" fill="${accent}"/>
      <g fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${art}</g>
    </svg>
  </div>
  <section class="panel" aria-label="Service task">
${input.content}
  </section>
  <section class="note" aria-labelledby="details"><h2 id="details">Service details</h2><p>${input.details}</p></section>
</main>
<footer><small>Demonstration service · No information is sent</small></footer>
<script>
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const output = document.getElementById(form.dataset.output || 'confirmation');
    if (output) output.textContent = form.dataset.confirm;
  });
});
${input.script ?? ''}
</script>
</body>
</html>`
  return siteSchema.parse({
    id: input.id, title: input.title, html, seeded: input.seeded,
    tasks: [{ id: input.id + '-task', goal: input.heading, steps: input.steps, success: input.success }],
  })
}
