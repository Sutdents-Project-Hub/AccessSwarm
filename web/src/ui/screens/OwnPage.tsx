import { useEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { ArrowRight, FileCheck, FilePlus, FileQuestion, FolderOpen, Paperclip, ShieldCheck, X } from 'lucide-react'
import { useText } from '../../i18n'
import { PageUnderLamp } from '../art/Scenes'
import { fromDrop, fromPicker, gather, pagesIn } from '../gather'
import type { Gathered, SiteFile } from '../gather'
import { useModelStatus } from '../model/client'
import { ScreenTitle, useRouter } from '../router'
import { forgetPage, getOwnPage, ownPageId, setOwnPage, startRun } from '../run/store'
import { samplePage } from '../samplePage'

const limit = 1024 * 1024
type Problem = 'empty' | 'size' | 'html' | 'read' | 'type'
interface Chosen extends Partial<Omit<Gathered, 'html'>> { html: string; name: string }

/** The visitor's files. They stay in memory, so a page can be completed after a first check. */
let pile: SiteFile[] = []
let latest: Chosen | undefined
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

const bytes = (text: string) => new TextEncoder().encode(text).length

function check(html: string): Problem | undefined {
  if (!html.trim()) return 'empty'
  if (bytes(html) > limit) return 'size'
  if (!/<[a-z][^>]*>/i.test(html)) return 'html'
}

export default function OwnPage() {
  const t = useText()
  const { go } = useRouter()
  const status = useModelStatus()
  const input = useRef<HTMLInputElement>(null)
  const problemText = useRef<HTMLParagraphElement>(null)
  const [chosen, setChosen] = useState<Chosen | undefined>(() => {
    const kept = getOwnPage()
    return kept && (latest?.html === kept.html ? latest : { html: kept.html, name: kept.title, pieces: kept.pieces })
  })
  const [pasted, setPasted] = useState('')
  const [problem, setProblem] = useState<Problem>()
  const [over, setOver] = useState(false)
  const [agreed, setAgreed] = useState(false)
  useEffect(() => { if (problem) problemText.current?.focus() }, [problem])

  async function open(files: SiteFile[], page: string) {
    if (files.find((entry) => entry.path === page)!.file.size > limit) { setProblem('size'); return }
    try {
      const { html, ...rest } = await gather(files, page)
      const found = check(html)
      setProblem(found)
      if (found) return
      pile = files
      latest = { html, name: page, ...rest }
      setChosen(latest)
    } catch { setProblem('read') }
  }
  /** New files with a page in them start over. Files without one complete the page that is already here. */
  async function take(incoming: SiteFile[] | Promise<SiteFile[]>) {
    setOver(false)
    let files: SiteFile[]
    try { files = await incoming } catch { setProblem('read'); return }
    if (!files.length) return
    const [page] = pagesIn(files)
    if (page) await open(files, page)
    else if (pile.length && chosen) await open([...pile.filter((old) => !files.some((entry) => entry.path === old.path)), ...files], chosen.name)
    else setProblem('type')
  }
  function start() {
    const page = chosen ?? (pasted.trim() ? { html: pasted, name: titleOf(pasted) ?? t.own.pasted } : undefined)
    const found = page ? check(page.html) : 'empty'
    setProblem(found)
    if (found || !page) return
    setOwnPage({ html: page.html, title: page.name, ...(chosen?.pieces?.length && { pieces: chosen.pieces }) })
    void startRun({ id: ownPageId, title: page.name, source: { html: page.html, mode: 'user' }, model: status.enabled && agreed })
    go('/run/' + ownPageId)
  }
  const drag = (event: DragEvent, inside: boolean) => { event.preventDefault(); setOver(inside) }
  const pages = chosen && pile.length ? pagesIn(pile) : []
  // A phone has nothing to drag and no folders to choose.
  const mouse = matchMedia('(pointer: fine)').matches
  const folders = 'webkitdirectory' in HTMLInputElement.prototype && mouse
  const picker = (folder: boolean) => <input ref={folder ? undefined : input} className="visually-hidden" type="file" multiple {...(folder && { webkitdirectory: '' })}
    onChange={(event) => { void take(fromPicker(event.target.files ?? [])); event.target.value = '' }}/>
  // Browsers cannot run these. They become scripts when the site is built.
  const unbuilt = [...chosen?.left ?? [], ...chosen?.missing ?? []].some((path) => /\.(?:jsx|tsx?|vue|svelte)(?:[?#]|$)/i.test(path))
  const list = (paths: string[]) => paths.slice(0, 4).map(nameOf).join(t.own.comma) + (paths.length > 4 ? t.own.others(paths.length - 4) : '')
  const size = chosen && (bytes(chosen.html) / 1024).toLocaleString(t.htmlLang, { maximumFractionDigits: 1 }) + ' KB'

  return <div className="own">
    <section className={'drop' + (over ? ' drop-over' : '') + (chosen ? ' drop-ready' : '')}
      onDragEnter={(event) => drag(event, true)} onDragOver={(event) => drag(event, true)} onDragLeave={(event) => drag(event, false)}
      onDrop={(event) => { event.preventDefault(); void take(fromDrop(event.dataTransfer)) }}>
      <PageUnderLamp className="drop-art"/>
      {chosen ? <p className="drop-file"><FileCheck aria-hidden="true"/><strong>{t.own.ready(nameOf(chosen.name), size ?? '')}</strong>
        <button type="button" className="round" aria-label={t.own.remove} title={t.own.remove} onClick={() => { forgetPage(); pile = []; latest = undefined; setChosen(undefined); setPasted(''); input.current?.focus() }}><X aria-hidden="true"/></button></p>
        : <><p className="drop-words" aria-hidden="true">{over ? t.own.dropNow : mouse ? t.own.drop : t.own.pick}</p>
          <div className="drop-ways"><label className="button"><FilePlus aria-hidden="true"/>{t.own.choose}{picker(false)}</label>
            {folders && <label className="button"><FolderOpen aria-hidden="true"/>{t.own.chooseFolder}{picker(true)}</label>}</div></>}
    </section>
    <section className="own-words">
      <ScreenTitle page={t.nav.own}>{t.own.title}</ScreenTitle>
      <p className="lead">{t.own.line}</p>
      {chosen && (pages.length > 1 || !!chosen.joined?.length || !!chosen.missing?.length || !!chosen.left?.length) && <div className="own-files">
        {pages.length > 1 && <label className="own-which">{t.own.which}<select value={chosen.name} onChange={(event) => void open(pile, event.target.value)}>
          {pages.map((path) => <option key={path}>{path}</option>)}</select></label>}
        {!!chosen.joined?.length && <p><Paperclip aria-hidden="true"/><span>{t.own.joined(list(chosen.joined))}</span></p>}
        {unbuilt && <p><FileQuestion aria-hidden="true"/><span>{t.own.unbuilt}</span></p>}
        {!unbuilt && !!chosen.left?.length && <p><FileQuestion aria-hidden="true"/><span>{t.own.left(list(chosen.left))}</span></p>}
        {!unbuilt && !!chosen.missing?.length && <div className="own-missing"><p><FileQuestion aria-hidden="true"/><span>{t.own.missing(list(chosen.missing))}</span></p>
          <label className="button"><FilePlus aria-hidden="true"/>{t.own.addFiles}{picker(false)}</label></div>}
      </div>}
      {!chosen && <div className="own-others">
        <button type="button" className="button" onClick={() => { setChosen({ html: samplePage, name: t.own.sampleName }); setProblem(undefined) }}>{t.own.sample}</button>
        <details className="fold" open={!!pasted || undefined}><summary>{t.own.paste}</summary>
          <label htmlFor="paste" className="visually-hidden">{t.own.pasteLabel}</label>
          <textarea id="paste" rows={7} spellCheck={false} value={pasted} onChange={(event) => { setPasted(event.target.value); setProblem(undefined) }} placeholder="<!doctype html>"/></details>
        <details className="fold"><summary>{t.own.how}</summary>
          <ol className="steps">{t.own.howSteps.map((step) => <li key={step}>{step}</li>)}</ol><p className="hint">{t.own.howNote}</p></details>
      </div>}
      {problem && <p className="error" role="alert" ref={problemText} tabIndex={-1}>{t.own.errors[problem]}</p>}
      {status.enabled && status.model && <label className="check"><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)}/>
        <span>{t.own.consent}<small>{t.own.consentNote(status.model)}</small></span></label>}
      <button type="button" className="button button-primary button-large" onClick={start}>{t.own.action}<ArrowRight aria-hidden="true"/></button>
      <p className="hint">{t.own.actionHint}</p>
      <p className="own-limits"><ShieldCheck aria-hidden="true"/>{t.own.limits}</p>
    </section>
  </div>
}

function titleOf(html: string): string | undefined {
  return new DOMParser().parseFromString(html, 'text/html').title.trim().slice(0, 80) || undefined
}
