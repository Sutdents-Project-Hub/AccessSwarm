import type { AgentName } from '../run/types'

export type AgentMood = 'idle' | 'busy' | 'happy' | 'unhappy'

const shell = 'M60 18 L95 38 L95 78 L60 98 L25 78 L25 38 Z'
const tone: Record<AgentName, { body: string; side: string }> = {
  explorer: { body: 'var(--art-blue)', side: 'var(--art-blue-deep)' },
  developer: { body: 'var(--art-cream)', side: 'var(--art-cream-deep)' },
  reviewer: { body: 'var(--art-ice)', side: 'var(--art-ice-deep)' },
}

function Face({ mood }: { mood: AgentMood }) {
  if (mood === 'idle') return <g className="art-line-thin" stroke="var(--muted)"><path d="M45 60h9M66 60h9"/></g>
  if (mood === 'happy') return <g className="art-line-thin" stroke="var(--path-ok)" strokeWidth="4"><path d="M44 62q5-8 10 0M66 62q5-8 10 0"/></g>
  if (mood === 'unhappy') return <g className="art-line-thin" stroke="var(--fail)" strokeWidth="4"><path d="m45 55 9 5-9 4M75 55l-9 5 9 4"/></g>
  return <g fill="var(--path-ok)"><rect className="agent-eye" x="45" y="53" width="8" height="13" rx="4"/><rect className="agent-eye" x="67" y="53" width="8" height="13" rx="4"/></g>
}

/** One of the three hexagon workers. The tool tells them apart, colour only supports it. */
export function AgentFigure({ agent, mood, className = '' }: { agent: AgentName; mood: AgentMood; className?: string }) {
  const { body, side } = tone[agent]
  return <svg className={'agent agent-' + mood + ' ' + className} viewBox="0 0 120 124" aria-hidden="true" focusable="false">
    <ellipse cx="60" cy="117" rx="27" ry="4.5" fill="var(--art-shadow)"/>
    <g className="agent-wings" fill="var(--art-wing)" stroke="var(--art-wing-line)" strokeWidth="2.5">
      <path d="M31 40C13 13 0 25 6 41c4 11 16 14 26 12z"/><path d="M89 40c18-27 31-15 25 1-4 11-16 14-26 12z"/>
    </g>
    <g className="agent-body">
      <path d="M48 96v12M72 96v12" stroke={side} strokeWidth="7" strokeLinecap="round"/>
      <path d="M43 109h11M66 109h11" stroke="var(--art-ink)" strokeWidth="6" strokeLinecap="round"/>
      <path d={shell} fill={body} stroke={body} strokeWidth="13" strokeLinejoin="round"/>
      <path d="M95 57V78L60 98 25 78V72q35 21 70-15Z" fill={side} stroke={side} strokeWidth="10" strokeLinejoin="round"/>
      <rect x="32" y="43" width="56" height="33" rx="15" fill="var(--art-ink)"/>
      <Face mood={mood}/>
      {agent === 'explorer' && <g>
        <path d="M52 17 47 5M68 17l5-12" stroke="var(--art-blue-deep)" strokeWidth="4" strokeLinecap="round"/>
        <circle cx="46" cy="5" r="4.5" fill="var(--path-ok)"/><circle cx="74" cy="5" r="4.5" fill="var(--path-ok)"/>
        <g transform="rotate(8 98 88)">
          <path d="M91 80h13l3 17H88z" fill="var(--barrier)"/><path d="M92 79q5.500-14 11 0" fill="none" stroke="var(--art-ink)" strokeWidth="3.500"/>
          <path d="M87 98h21" stroke="var(--art-ink)" strokeWidth="5" strokeLinecap="round"/><path d="M97.500 85v7" stroke="#fff" strokeWidth="4" strokeLinecap="round"/>
        </g>
      </g>}
      {agent === 'developer' && <g>
        <path d="M27 35q4-23 33-24 29 1 33 24Z" fill="var(--art-royal)"/><path d="M22 35h76" stroke="var(--art-royal-deep)" strokeWidth="7" strokeLinecap="round"/>
        <path d="M56 11h8v10h-8z" fill="var(--path-ok)"/>
        <g transform="rotate(28 100 86)" stroke="var(--art-ink)" strokeWidth="2.500">
          <path d="M95.500 78h9v27a4.500 4.500 0 0 1-9 0z" fill="var(--path-ok)"/>
          <path d="M91 64v9l5 6h8l5-6v-9l-5 2v5h-8v-5z" fill="#DCE6FA"/>
        </g>
      </g>}
      {agent === 'reviewer' && <g>
        <circle cx="49" cy="59.500" r="13" fill="none" stroke="var(--art-royal)" strokeWidth="4"/><circle cx="71" cy="59.500" r="13" fill="none" stroke="var(--art-royal)" strokeWidth="4"/>
        <path d="M33 26q27-21 54 0" fill="none" stroke="var(--art-royal)" strokeWidth="7" strokeLinecap="round"/>
        <g transform="rotate(-9 97 88)">
          <rect x="85" y="70" width="25" height="33" rx="4" fill="#fff" stroke="var(--art-ink)" strokeWidth="2.500"/>
          <path d="M92 69h11" stroke="var(--art-ink)" strokeWidth="5" strokeLinecap="round"/>
          {mood === 'unhappy'
            ? <path d="m92 82 11 11m0-11L92 93" stroke="#B3402F" strokeWidth="4" strokeLinecap="round"/>
            : <path d="m91 88 5 5 9-11" fill="none" stroke={mood === 'happy' ? '#0B6E57' : '#8A99B4'} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>}
        </g>
      </g>}
    </g>
  </svg>
}
