# Held-out pages, second round

## Author and independence

- Written by Claude Opus 5.6 (Claude Code sub-agent), 24 December 2026.
- The author worked in an empty folder with only the written brief: the JSON schema, the list of barrier kinds and the list of topics to avoid. The author did not open the AccessSwarm engine, its development pages, its tests, its evaluation results or the first held-out set.
- Each page copies patterns found on ordinary websites. No page was tried against the repair engine, and none was changed because of what the engine might or might not handle.
- All organisations, people, phone numbers and references are invented.

## What is in the set

12 pages, 6 in English and 6 in Traditional Chinese, one task each. Every page is a single HTML document with its own markup, CSS and script style, and no outside requests.

- 7 pages have barriers that stop the keyboard task. Each has two or three on the same task path.
- 3 pages can be finished by keyboard but have low-vision, screen-reader or colour problems.
- 2 pages are ordinary pages with one small real problem.

### Keyboard task is blocked

| Page | Seeded barriers | Manual fix |
| --- | --- | --- |
| `larkspur-playhouse-seats` (theatre seats, en) | `unreachable-control` `#seat-d6`: seats are plain `div`s redrawn by script. `custom-select` `#delivery-face`: `div` and `li` dropdown. | Give seats a button role, tab stop, key handling and focus that survives the redraw. Do the same for the dropdown face and its options. |
| `maple-paw-adoption` (dog adoption, zh) | `click-only-upload` `#home-photo-drop`: drop area opens a hidden file input on click. `focus-trap` `#story`: the text box uses Tab and Shift+Tab to indent. | Make the drop area a keyboard-operable button. Move indenting to Ctrl+]. |
| `tarn-valley-water-leak` (water bill, en) | `unreachable-control` `#days-more`: stepper made of `span`s. `failed-submit` `#send-claim`: the button listens for `mousedown` only. | Use real buttons in the stepper. Send on `click`. |
| `qingyun-scholarship-order` (scholarship ranking, zh) | `drag-only-ordering` `#wish-marine`: pointer dragging over a list rendered from an array. `failed-activation` `#lock-order`: `role="button"` that ignores keys. | Make rows focusable and move them in the array with the arrow keys, keeping focus. Use a real button. |
| `norrfjord-air-sports-bags` (airline, en) | `hover-menu` `#nav-baggage`: submenu appears on `:hover` only. `failed-activation` `#kit-ski`: focusable tile that ignores keys. | Make the menu label a button that opens the submenu. Handle Enter and Space on tiles. |
| `old-street-lost-property` (lost property, zh) | `unreachable-menu` `#menu-umbrella`: items have `tabindex="-1"` and there is no arrow-key support. `focus-trap` `#claim-sheet`: the dialog cycles focus between its two inputs and never reaches the buttons. | Make menu items focusable and operable. Include buttons in the dialog's focus cycle. |
| `quarry-lane-bulky-waste` (council collection, en) | `unreachable-control` `#patch-east`: SVG map area. `unreachable-control` `#day-17`: calendar cell redrawn by script. `click-only-upload` `#add-photo`: link without `href`. | Give the map area a button role, tab stop and key handling. Put a focusable button in each free day. Use a real button for the photo. |

### Keyboard task works, with other problems

| Page | Seeded problems | Manual fix |
| --- | --- | --- |
| `yuling-observatory-night` (observatory, zh) | `colour-only-status` on four lamps, `low-contrast` `#moon-note`, `very-small-text` `#fine-print` (9px) | Name each lamp's status, lighten the note, enlarge the small print. |
| `old-mill-photo-archive` (photo prints, en) | `missing-alt` on two photos, `missing-label` `#print-size` and `#buyer-email`, `low-contrast` on three catalogue numbers | Describe the photos, connect the labels, darken the numbers. |
| `linjiang-choir-audition` (choir, zh) | `silent-error` `#singer-phone`: a bad number only turns the field pink. `removed-focus-ring` `#hand-in`. `colour-only-status` `#part-alto` and `#part-tenor`: vacancies shown by red text. | Show and announce the error, restore the ring, write the vacancy in words. |

### Ordinary pages

| Page | Seeded problem | Manual fix |
| --- | --- | --- |
| `beekeepers-honey-show` (honey show, en) | `missing-alt` `#last-winner` | Describe the picture. |
| `shiguang-watch-care` (watch repair, zh) | `very-small-text` `#insure-text` (8.5px) | Enlarge the text. |

## How to read the labels

- For interaction barriers, `seeded` lists the one instance on the task path. Other instances of the same component have the same barrier. A tool that reports them is right, so do not count them as false alarms:
  - `larkspur-playhouse-seats`: every unsold seat (`#house .seat:not(.sold)`), and the three delivery options
  - `tarn-valley-water-leak`: `#days-less`
  - `qingyun-scholarship-order`: the other three `.wish__row` items
  - `norrfjord-air-sports-bags`: the other three `.tile` items
  - `old-street-lost-property`: `#menu-bottle` and `#menu-keys`
  - `quarry-lane-bulky-waste`: `#patch-north`, `#patch-south` and every other `td.free`
- For visual and screen-reader problems, `seeded` lists every instance.
- `hover-menu`, `unreachable-menu` and the dialog `focus-trap` point to the container. The step that fails is on an element inside it. For `#story` the seeded element holds the focus, and the step that fails is the next one, `#send-application`.
- An `arrow-up` step means "focus the item and press Up once". A mouse user drags the item above the one named in `success.other`.
- A custom dropdown is two `enter` steps, one on the face and one on the option. A repair that swaps in a native `select` or uses arrow keys inside the list may be usable and still not match these steps, so check such cases by hand.

## Verification

Run with Playwright 1.66.1 (headless Chromium 161), zod 4.6.7 and axe-core 4.14.1. The scripts and the repaired copies are not part of this folder.

1. Schema, file count, unique page and element ids, size, forbidden wording, external addresses.
2. Mouse: real pointer clicks and drags finish all 12 tasks. Native `select` values are set through Playwright, because headless Chromium does not draw the system popup.
3. Keyboard: real key presses only, never `element.focus()`. The 7 blocked pages stop at the first seeded barrier, after a full cycle with Tab and with Shift+Tab. The other 5 finish.
4. Manual fixes: all 12 tasks finish by keyboard and still finish by mouse.
5. One barrier at a time: for each of the 15 task-blocking barriers, every other barrier on that page was fixed. The task still stopped at the remaining one.
6. axe-core ran on load and after each step, along with a check for visible text under 12px. Every seeded `missing-alt`, `missing-label`, `low-contrast` and `very-small-text` had a result, and there were no violations outside `seeded`. The repaired pages had none.
7. Focus ring: each tab stop reached from page load was compared with its unfocused style. Only `#hand-in` had no change.
8. `silent-error` was confirmed by submitting a bad number and finding no change in page text or `aria-invalid`. For `colour-only-status`, the elements were confirmed to have no text or name giving the status.

Not checked: real screen readers, browsers other than Chromium, and small screens.
