import { siteSchema } from '../engine/contracts'
import type { BarrierKind, Predicate, Site, Step } from '../engine/contracts'
import { press, sees, type } from './template'

function page(id: string, title: string, body: string, steps: Step[], seeds: [BarrierKind, string][]): Site {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>
<body><main><h1>${title}</h1>
${body}
</main></body></html>`
  return siteSchema.parse({ id, title, html, tasks: [{ id, goal: title, steps, success: steps.at(-1)!.success }],
    seeded: seeds.map(([kind, selector]) => ({ kind, selector })) })
}

const state = (selector: string, name: string, equals: string): Predicate => ({ kind: 'attribute', selector, name, equals })
const select = (selector: string, value: string): Step => ({ selector, action: 'select', value, success: { kind: 'value', selector, equals: value } })

export const workflows = [
  page('press-room', 'Order a print', `
    <div id="sizes" onclick="choices.hidden=false;this.dataset.shown='yes'">Size</div>
    <ul hidden id="choices" onclick="sizes.textContent=event.target.textContent;this.hidden=true">
      <li id="folio">Folio</li><li id="letter">Letter</li>
    </ul>
    <form><button type="button" id="printOrder" onpointerup="receipt.value=sizes.textContent+' ordered'">Order</button>
    <output id="receipt"></output></form>`, [
    press('#sizes', state('#sizes', 'data-shown', 'yes')), press('#folio', sees('#sizes', 'Folio')),
    press('#printOrder', sees('#receipt', 'Folio ordered')),
  ], [['custom-select', '#sizes'], ['unreachable-control', '#folio'], ['failed-submit', '#printOrder']]),

  page('roster', 'Choose a volunteer date', `
    <style>.folded{display:none}</style>
    <div tabindex="0" id="dates" onmousedown="calendar.className='shown'">Dates</div>
    <table id="calendar" class="folded"><caption>August</caption><tr><th>Thursday</th><th>Friday</th></tr>
    <tr><td id="thu" data-day="12">12</td><td id="fri" data-day="13">13</td></tr></table>
    <output id="day"></output>
    <script>calendar.onclick=e=>{ if(e.target.dataset.day) day.value=e.target.dataset.day }</script>`, [
    press('#dates', state('#calendar', 'class', 'shown')), press('#fri', sees('#day', '13')),
  ], [['failed-activation', '#dates'], ['unreachable-control', '#fri']]),

  page('gear', 'Browse camera rentals', `
    <nav onmouseenter="rentals.hidden=false;this.dataset.ready='1'" onmouseleave="rentals.hidden=true" id="browse">
    <button id="gear">Equipment</button><div id="rentals" hidden><span id="lens" onclick="item.value='Lens'">Lens</span></div></nav>
    <output id="item"></output>`, [
    press('#gear', state('#browse', 'data-ready', '1')), press('#lens', sees('#item', 'Lens')),
  ], [['hover-menu', '#gear'], ['unreachable-control', '#lens']]),

  page('queue', 'Prioritize an export', `
    <ol id="queue"><li draggable="true" id="slow">Long</li><li draggable="true" id="rush">Short</li></ol>
    <span id="save" onclick="saved.value=queue.firstElementChild.textContent">Run first</span><output id="saved"></output>
    <script>
    queue.ondragstart=e=>e.dataTransfer.setData('text/plain', e.target.id)
    queue.ondragover=e=>e.preventDefault()
    queue.ondrop=e=>e.target.before(document.getElementById(e.dataTransfer.getData('text/plain')))
    </script>`, [
    press('#rush', { kind: 'before', selector: '#rush', other: '#slow' }, 'arrow-up'), press('#save', sees('#saved', 'Short')),
  ], [['drag-only-ordering', '#rush'], ['unreachable-control', '#save']]),

  page('invoice', 'Edit invoice notes', `
    <label>Notes<textarea id="memo"></textarea></label><button id="proof" onclick="posted.value=memo.value+String(1)">Preview</button><div id="post" onclick="posted.value='Sent '+memo.value">Post</div>
    <button id="discard">Discard</button><output id="posted"></output>
    <script>memo.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();memo.setRangeText('  ')}}</script>`, [
    type('#memo', 'Blue'), press('#proof', sees('#posted', 'Blue1')), press('#post', sees('#posted', 'Sent Blue')),
  ], [['focus-trap', '#memo'], ['unreachable-control', '#post']]),

  page('tour', 'Read the tour policy and join', `
    <div id="tour" onclick="terms.showModal()">Policy</div>
    <dialog id="terms" aria-label="Policy" oncancel="event.preventDefault()">
      <button id="agree" onclick="if(event.detail)terms.close()">Understood</button>
    </dialog>
    <button id="join" onclick="joined.value='Joined'">Join</button><output id="joined"></output>`, [
    press('#tour', { kind: 'focus', selector: '#agree' }),
    press('#agree', { kind: 'focus', selector: '#tour' }, 'escape'), press('#join', sees('#joined', 'Joined')),
  ], [['unreachable-control', '#tour'], ['focus-trap', '#agree']]),

  page('proofs', 'Submit artwork for proofing', `
    <section id="wizard"><span id="startProof" onclick="this.parentNode.dataset.page='file';pickFile.hidden=false">New</span>
    <div hidden id="pickFile" onclick="art.click()">Attach</div>
    <input type="file" id="art" hidden onchange="receipt.value=this.files[0].name;sendProof.hidden=false">
    <output id="receipt"></output><div hidden tabindex="0" id="sendProof" onmouseup="receipt.value+=' queued'">Send</div></section>`, [
    press('#startProof', state('#wizard', 'data-page', 'file')),
    { selector: '#pickFile', action: 'upload', value: 'line.txt', success: sees('#receipt', 'line.txt') },
    press('#sendProof', sees('#receipt', 'line.txt queued')),
  ], [['unreachable-control', '#startProof'], ['click-only-upload', '#pickFile'], ['failed-activation', '#sendProof']]),

  page('catalogue', 'Open a catalogue entry on page two', `
    <nav id="pages"><span data-index="1">1</span><span data-index="2" id="second">2</span></nav>
    <section id="entries"></section><output id="opened"></output>
    <script>
    const $=root=>({on:(type,selector,fn)=>root.addEventListener(type,e=>{
      const match=e.target.closest(selector);if(match)fn.call(match)
    })})
    $(pages).on('click','[data-index]',function(){
      entries.innerHTML='<span id="entry" tabindex="0" role="button">Page '+this.dataset.index+'</span>'
    })
    $(entries).on('click','[role=button]',function(){opened.value=this.textContent})
    </script>`, [
    press('#second', sees('#entries', 'Page 2')), press('#entry', sees('#opened', 'Page 2')),
  ], [['unreachable-control', '#second'], ['failed-activation', '#entry']]),

  page('archives', 'Expand an archive and read a letter', `
    <div id="archive" onclick="list.hidden=!list.hidden;this.classList.toggle('expanded')">Letters</div>
    <section hidden id="list"><span id="letter" onpointerdown="viewer.value='Spring'">March</span></section>
    <output id="viewer"></output>`, [
    press('#archive', state('#archive', 'class', 'expanded')), press('#letter', sees('#viewer', 'Spring')),
  ], [['unreachable-menu', '#archive'], ['unreachable-control', '#letter']]),

  page('voucher', 'Correct a missing voucher code', `
    <form novalidate onsubmit="event.preventDefault();notice.hidden=!!code.value;accepted.value=code.value">
    <label>Code<input id="code" required></label><p id="notice" hidden>Enter a code.</p>
    <button id="redeem">Redeem</button><output id="accepted"></output></form>`, [
    press('#redeem', { kind: 'activated', selector: '#redeem' }), type('#code', 'Pine'), press('#redeem', sees('#accepted', 'Pine')),
  ], [['silent-error', '#notice']]),

  page('lamps', 'Inspect charging bays', `
    <style>i{display:inline-block;width:12px;height:12px;border-radius:50%}</style>
    <ul><li>Bay A <i id="a" style="background:green" title="Idle"></i></li>
    <li>Bay B <i id="b" style="background:orange" title="Charging"></i></li></ul>
    <div id="hours" style="font-size:10px"><b>Closes</b> at sunset.</div>
    <button id="refresh" onclick="stamp.value='Current'">Refresh</button><output id="stamp"></output>`, [
    press('#refresh', sees('#stamp', 'Current')),
  ], [['colour-only-status', '#a'], ['colour-only-status', '#b'], ['very-small-text', '#hours']]),

  page('native-district', 'Choose a delivery district', `
    <label>District <select id="district" lang="zh-Hant" onchange="receipt.value=event.isTrusted?this.value:''">
    <option value="">請選擇</option><option disabled>北門</option><option value="1">南街</option>
    <option value="2">南灣</option></select></label><output id="receipt"></output>`, [
    select('#district', '2'),
  ], []),

  page('native-disclosure', 'Read the event timetable', `
    <details><summary id="timetable">Timetable</summary><button id="evening" onclick="sessionTime.value='Evening'">Evening</button></details>
    <output id="sessionTime"></output>`, [
    press('#timetable', { kind: 'activated', selector: '#timetable' }), press('#evening', sees('#sessionTime', 'Evening')),
  ], []),

  page('native-validation', 'Read an accessible validation message', `
    <form onsubmit="event.preventDefault()"><label>Alias <input required id="alias" oninvalid="notice.textContent='Required'"></label>
    <div aria-live="polite"><p id="notice"></p></div><button id="submitAlias">Save</button></form>
    <div class="error-message">Example</div>`, [
    press('#submitAlias', sees('#notice', 'Required')),
  ], []),
]
