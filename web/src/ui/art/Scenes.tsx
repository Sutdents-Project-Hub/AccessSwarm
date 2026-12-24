/** Larger drawings for screens that have nothing else to show. Decorative: text beside them says the same. */

export function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path d="M24 5 41 14.500v19L24 43 7 33.500v-19z" fill="var(--raised)" stroke="var(--raised)" strokeWidth="6" strokeLinejoin="round"/>
    <path d="M12 31c0-6 5-7 12-7s12-1 12-7" fill="none" stroke="var(--path-ok)" strokeWidth="4" strokeLinecap="round"/>
    <circle cx="12" cy="31" r="4.500" fill="var(--path-ok)"/><circle cx="24" cy="24" r="4.500" fill="var(--barrier)"/><circle cx="36" cy="17" r="4.500" fill="var(--path-ok)"/>
  </svg>
}

/** A mouse left unplugged beside the keyboard. */
export function UnpluggedMouse({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 170 120" aria-hidden="true" focusable="false">
    <path d="M104 40C96 12 74 10 58 24S34 56 14 46" fill="none" stroke="var(--art-royal)" strokeWidth="6" strokeLinecap="round"/>
    <path d="M1 44h11v-5h6v16h-6v-5H1" fill="var(--art-ice)" stroke="var(--art-ink)" strokeWidth="2"/>
    <g transform="rotate(24 122 76)">
      <rect x="93" y="35" width="58" height="80" rx="29" fill="var(--art-ice-deep)"/><rect x="93" y="31" width="58" height="78" rx="29" fill="var(--art-ice)"/>
      <path d="M93 66q29 11 58 0M122 32v37" fill="none" stroke="var(--art-ice-deep)" strokeWidth="3"/><rect x="117" y="43" width="10" height="17" rx="5" fill="var(--art-ink)"/>
    </g>
  </svg>
}

/** A page lying on the desk under an inspection lamp. */
export function PageUnderLamp({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 360 250" aria-hidden="true" focusable="false">
    <path d="M24 226h312" stroke="var(--line)" strokeWidth="6" strokeLinecap="round"/>
    <path d="M300 222 324 122 244 40" fill="none" stroke="var(--art-royal)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M274 225h52" stroke="var(--art-royal-deep)" strokeWidth="13" strokeLinecap="round"/>
    <circle cx="324" cy="122" r="9" fill="var(--art-cream)" stroke="var(--art-royal-deep)" strokeWidth="4"/>
    <g transform="rotate(-6 150 150)">
      <rect x="84" y="72" width="136" height="154" rx="11" fill="var(--art-ice-deep)"/><rect x="84" y="68" width="136" height="154" rx="11" fill="#fff"/>
      <path d="M84 79a11 11 0 0 1 11-11h114a11 11 0 0 1 11 11v13H84z" fill="var(--art-ice)"/>
      <g fill="#93a8cf"><circle cx="96" cy="80" r="3.200"/><circle cx="106" cy="80" r="3.200"/><circle cx="116" cy="80" r="3.200"/></g>
      <path d="M112 109h54M112 121h78" stroke="#B7C6DF" strokeWidth="7" strokeLinecap="round"/>
      <rect x="112" y="138" width="88" height="30" rx="6" fill="#FFF6E5" stroke="#8A5A00" strokeWidth="3" strokeDasharray="7 6"/>
      <path d="M156 161v-15m-6 6 6-6 6 6" fill="none" stroke="#8A5A00" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="112" y="184" width="50" height="20" rx="6" fill="var(--art-ink)"/>
      <path d="M97 115c-22 20-22 58 0 79" fill="none" stroke="#8A5A00" strokeWidth="4" strokeLinecap="round" strokeDasharray="1 8"/>
      <g fill="var(--art-ink)" stroke="var(--path-ok)" strokeWidth="3.500"><circle cx="99" cy="115" r="8"/><circle cx="99" cy="194" r="8"/></g>
    </g>
    <path d="m205 70 14 118-124 20-6-24z" fill="#ffd894" opacity=".28"/>
    <g transform="rotate(43 236 48)"><path d="M204 66q4-38 32-38t32 38z" fill="var(--art-royal)"/><path d="M198 68h76" stroke="var(--art-royal-deep)" strokeWidth="9" strokeLinecap="round"/><path d="M222 73h28a14 10 0 0 1-28 0z" fill="#ffe7bf"/></g>
  </svg>
}

/** A path of Tab stops that ends in the air. */
export function LostPath({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 420 200" aria-hidden="true" focusable="false">
    <g className="keycap keycap-live keycap-down"><rect className="keycap-side" x="20" y="96" width="110" height="60" rx="12"/><g className="keycap-top"><rect x="20" y="88" width="110" height="60" rx="12"/><path d="M38 118h20m-8-8 8 8-8 8M64 109v18" fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round"/><text x="78" y="125" fontSize="21" fontWeight="700">Tab</text></g></g>
    <path d="M136 118c34 0 30-56 64-56s30 48 64 48" fill="none" stroke="var(--path-ok)" strokeWidth="6" strokeLinecap="round"/>
    <path d="M264 110c30 0 38-40 74-44" fill="none" stroke="var(--barrier)" strokeWidth="6" strokeLinecap="round" strokeDasharray="4 14"/>
    <g fill="var(--bg)" strokeWidth="5"><circle cx="200" cy="62" r="13" stroke="var(--path-ok)"/><circle cx="264" cy="110" r="13" stroke="var(--path-ok)"/><circle cx="352" cy="64" r="15" stroke="var(--barrier)" strokeDasharray="6 7"/></g>
    <path d="M300 176h96M24 176h180" stroke="var(--line)" strokeWidth="6" strokeLinecap="round"/><path d="m204 176 16 14m80-14-15 12" stroke="var(--line)" strokeWidth="6" strokeLinecap="round"/>
  </svg>
}
