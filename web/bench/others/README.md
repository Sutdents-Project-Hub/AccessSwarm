# Pages written by others

These 12 pages were written by people outside AccessSwarm. They were already public on GitHub before we used them, so they are not secret test questions, and a model may have seen them before. They show that the pages were not written by us. They do not show that nobody had seen them.

An AI model (Claude) that had not seen the AccessSwarm engine moved each page into one file and wrote the task definitions. It did not know which pages the engine could repair. The pages came from a research list made for this project, and none of the 12 was swapped out for looking hard.

- Every source link points to a fixed commit, read on 24 and 25 December 2026. The licence texts are in `LICENSES/`. Keep that folder with the pages.
- The markup, scripts, attributes and styles that cause each problem are as the authors wrote them.
- `seeded` in each JSON file lists only the problems that stop a step of the task. It is not a full list of the problems on the page. Known problems outside the task are listed here under "Other known problems".
- We checked each page in Chromium with real mouse and key presses. The notes marked "When testing" come from those runs.

## 1. Animal Shelter donation page (`animal-shelter-donation`)

- **Original title:** Demo page with accessibility issues (Animal Shelter)
- **Author:** Microsoft (MicrosoftEdge/Demos); original demo by Christian Heilmann
- **Source:** <https://github.com/MicrosoftEdge/Demos/blob/82a3ca5b0e4aa28f45062a7a727edaa3d65ebfe2/devtools-a11y-testing/index.html>
- **Licence:** MIT, Copyright (c) Microsoft Corporation. Text: [microsoft-edge-demos-MIT.txt](LICENSES/microsoft-edge-demos-MIT.txt)
- **Barrier:** The amounts 50, 100 and 200 and the Donate control are `div` elements that only listen for clicks, so the keyboard never reaches them.
- **Did the author publish the answer?** No. The README says the page has accessibility issues by design but does not list them.
- **Other known problems:** The search field's label is not linked to it, the side menu links have `outline: none`, and several colour pairs are hard to read. The missing photo descriptions of the original are gone because the photos are gone.
- **Changes:**
  - The three style sheets and buttons.js were put inside the page; the light and dark versions were kept.
  - The five photos were replaced with plain coloured blocks and the remote favicon was removed.
  - alert('Thanks for your donation!') now writes the same words into an added #donation-notice paragraph.
  - The search form and links that would leave the page show a line of text in an added #page-notice paragraph.

## 2. School trip payment page (`school-trip-payment`)

- **Original title:** Details - Give permission for your child to go on a school trip - GOV.UK (service page q6)
- **Author:** Department for Education (DFE-Digital)
- **Source:** <https://github.com/DFE-Digital/school-trip-accessibility-service/blob/e5fe5268a7b02e015638229ba6e49ef38bef8044/app/views/service/q6.html>, <https://github.com/DFE-Digital/school-trip-accessibility-service/blob/e5fe5268a7b02e015638229ba6e49ef38bef8044/app/views/layouts/broken.html>
- **Licence:** MIT, Copyright (C) 2014 Crown Copyright (Government Digital Service). Text: [dfe-school-trip-MIT.txt](LICENSES/dfe-school-trip-MIT.txt), [govuk-frontend-MIT.txt](LICENSES/govuk-frontend-MIT.txt)
- **Barrier:** The donation slider is a `div` that only listens for mouse dragging, so the keyboard can neither reach nor move it.
- **Did the author publish the answer?** No. The repository has no list of the problems on this page.
- **Other known problems:** The page has two `h1` headings and the skip link is hidden by the original layout.
- **Changes:**
  - The Nunjucks page, its layout and the GOV.UK Prototype Kit 13.16.1 frame were filled in by hand as a first visit: no saved answers and no error summary.
  - The style sheet is GOV.UK Frontend 5.2.0 (the version in the repository's lock file) with the Prototype Kit's global styles, limited to the components on this page.
  - The GOV.UK web font, crest image, icons and crown drawing were left out; the logo is the text GOV.UK.
  - The framework script was left out because no component on this page depends on it.
  - The form and links that would leave the page show a line of text in an added #page-notice paragraph.

## 3. Bears article with comments (`bears-article-comments`)

- **Original title:** Accessibility assessment ("The trouble with Bears")
- **Author:** MDN contributors (mdn/learning-area)
- **Source:** <https://github.com/mdn/learning-area/blob/21973263ba859ff3477919087b488157f9d618a6/accessibility/assessment-start/index.html>
- **Licence:** CC0 1.0 Universal. Text: [mdn-learning-area-CC0-1.0.txt](LICENSES/mdn-learning-area-CC0-1.0.txt)
- **Barrier:** "Show comments" is a `div` with only a click handler, and the comment form stays hidden until it is used.
- **Did the author publish the answer?** Yes, in the [marking guide](https://github.com/mdn/learning-area/blob/21973263ba859ff3477919087b488157f9d618a6/accessibility/assessment-finished/marking-guide.md): "The show/hide comment control button is not current keyboard-accessible."
- **Other known problems:** The marking guide also lists unlinked labels on the comment fields and the search field, poor colours, headings made with `font`, and a table without header cells. Missing photo descriptions and the missing audio transcript are gone because those files are gone.
- **Changes:**
  - style.css and main.js were put inside the page and the Google Fonts link was removed.
  - The two photos and the audio player were replaced with plain coloured blocks.
  - The search form shows a line of text in an added #page-notice paragraph instead of being sent.

## 4. User research guide with folding sections (`research-guide-sections`)

- **Original title:** Accessibility tools audit test - Concertina items don't get keyboard focus - GDS accessibility team
- **Author:** Government Digital Service (GDS) accessibility team
- **Source:** <https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/tests/keyboard-access-concertina-items-dont-get-keyboard-focus.html>
- **Licence:** MIT, Copyright (c) 2017 Crown Copyright (Government Digital Service). Text: [gds-accessibility-tool-audit-MIT.txt](LICENSES/gds-accessibility-tool-audit-MIT.txt), [jquery-1.12.0-MIT.txt](LICENSES/jquery-1.12.0-MIT.txt)
- **Barrier:** The section headings are `dt` elements that only listen for clicks, so the keyboard cannot open a section.
- **Did the author publish the answer?** Yes. The page title, the file name and the repository's `tests.json` name the problem.
- **Changes:**
  - jquery-1.12.0.min.js, main.js and tests.css were put inside the page; the jQuery licence line was kept.
  - In main.js the three window.open() calls now show a line of text in the added #page-notice paragraph.
  - In tests.css two background images that pointed to other files were removed; no element here uses them.
  - Links that would leave the page show a line of text in #page-notice instead of navigating; their href values were kept.

## 5. Page with a lightbox (`lightbox`)

- **Original title:** Accessibility tools audit test - Lightbox - close button doesn't receive focus - GDS accessibility team
- **Author:** Government Digital Service (GDS) accessibility team
- **Source:** <https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/tests/keyboard-access-lightbox-close-button-doesnt-receive-focus.html>
- **Licence:** MIT, Copyright (c) 2017 Crown Copyright (Government Digital Service). Text: [gds-accessibility-tool-audit-MIT.txt](LICENSES/gds-accessibility-tool-audit-MIT.txt), [jquery-1.12.0-MIT.txt](LICENSES/jquery-1.12.0-MIT.txt)
- **Barrier:** The X that closes the lightbox is a `span` that only listens for clicks, so the keyboard never reaches it. The Escape key does close the lightbox, so this is an obstacle, not a complete block.
- **Did the author publish the answer?** Yes. The page title, the file name and the repository's `tests.json` name the problem.
- **When testing:** The lightbox is hidden both before the task and after it, so the final condition is already true when the page loads. Check that both steps pass.
- **Changes:**
  - jquery-1.12.0.min.js, main.js and tests.css were put inside the page; the jQuery licence line was kept.
  - In main.js the three window.open() calls now show a line of text in the added #page-notice paragraph.
  - In tests.css two background images that pointed to other files were removed; no element here uses them.
  - Links that would leave the page show a line of text in #page-notice instead of navigating; their href values were kept.

## 6. Benefits drop-down menu (`benefits-menu`)

- **Original title:** Accessibility tools audit test - Dropdown navigation - only the top level items receive focus - GDS accessibility team
- **Author:** Government Digital Service (GDS) accessibility team
- **Source:** <https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/tests/keyboard-access-dropdown-navigation-only-the-top-level-items-receive-focus.html>
- **Licence:** MIT, Copyright (c) 2017 Crown Copyright (Government Digital Service). Text: [gds-accessibility-tool-audit-MIT.txt](LICENSES/gds-accessibility-tool-audit-MIT.txt), [jquery-1.12.0-MIT.txt](LICENSES/jquery-1.12.0-MIT.txt)
- **Barrier:** The submenu is only shown by a CSS `:hover` rule, so its links never appear for a keyboard user.
- **Did the author publish the answer?** Yes. The page title, the file name and the repository's `tests.json` name the problem.
- **Changes:**
  - jquery-1.12.0.min.js, main.js and tests.css were put inside the page; the jQuery licence line was kept.
  - In main.js the three window.open() calls now show a line of text in the added #page-notice paragraph.
  - In tests.css two background images that pointed to other files were removed; no element here uses them.
  - Links that would leave the page show a line of text in #page-notice instead of navigating; their href values were kept.
  - The menu links are placeholders (href="#"), so opening one also shows its name in #page-notice.

## 7. Webchat launcher (`launch-webchat`)

- **Original title:** Accessibility tools audit test - Fake button is not keyboard accessible - GDS accessibility team
- **Author:** Government Digital Service (GDS) accessibility team
- **Source:** <https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/tests/keyboard-access-fake-button-is-not-keyboard-accessible.html>
- **Licence:** MIT, Copyright (c) 2017 Crown Copyright (Government Digital Service). Text: [gds-accessibility-tool-audit-MIT.txt](LICENSES/gds-accessibility-tool-audit-MIT.txt), [jquery-1.12.0-MIT.txt](LICENSES/jquery-1.12.0-MIT.txt)
- **Barrier:** "launch webchat" is a `div` that only listens for clicks, so the keyboard never reaches it.
- **Did the author publish the answer?** Yes. The page title, the file name and the repository's `tests.json` name the problem.
- **Changes:**
  - jquery-1.12.0.min.js, main.js and tests.css were put inside the page; the jQuery licence line was kept.
  - In main.js the three window.open() calls now show a line of text in the added #page-notice paragraph.
  - In tests.css two background images that pointed to other files were removed; no element here uses them.
  - Links that would leave the page show a line of text in #page-notice instead of navigating; their href values were kept.

## 8. Page with two links (`two-links`)

- **Original title:** Accessibility tools audit results - Example keyboard trap - GDS accessibility team
- **Author:** Government Digital Service (GDS) accessibility team
- **Source:** <https://github.com/alphagov/accessibility-tool-audit/blob/e9e46115caf55f07a9302a5ee187687870510a09/example-pages/keyboardtrap.html>
- **Licence:** MIT, Copyright (c) 2017 Crown Copyright (Government Digital Service). Text: [gds-accessibility-tool-audit-MIT.txt](LICENSES/gds-accessibility-tool-audit-MIT.txt), [jquery-1.12.0-MIT.txt](LICENSES/jquery-1.12.0-MIT.txt)
- **Barrier:** The first link cancels every key press and opens a window instead, so Tab never moves on to the second link.
- **Did the author publish the answer?** Yes. The text on the page itself describes the problem.
- **When testing:** The trap holds forward Tab. Shift+Tab from a fresh page load starts at the end of the page and reaches "honey" without touching the trap.
- **Changes:**
  - jquery-1.12.0.min.js and main.js were put inside the page; the jQuery licence line was kept.
  - In main.js the three window.open() calls now show a line of text in the added #page-notice paragraph.
  - Links that would leave the page show a line of text in #page-notice instead of navigating; their href values were kept.

## 9. Two links with a button between them (`link-button-link`)

- **Original title:** Focusable element has no keyboard trap via standard navigation (ACT rule a1b64e), Failed Example 1
- **Author:** ACT Rules Community Group (Anne Thyme Nørregaard, Carlos Duarte, Dagfinn Rømen, Geir Sindre Fossøy, Malin Øvrebø, Shadi Abou-Zahra, Stein Erik Skotkjerra, Tom Brunet)
- **Source:** <https://github.com/act-rules/act-rules.github.io/blob/9741a95ebe8921d568d1b69af73c1a2ed02532ef/_rules/focusable-no-keyboard-trap-standard-nav-a1b64e.md#L138-L142>
- **Licence:** W3C Software and Document Notice and License. Text: [act-rules-W3C-Software-and-Document.txt](LICENSES/act-rules-W3C-Software-and-Document.txt)
- **Notice:** This software or document includes material copied from or derived from "Focusable element has no keyboard trap via standard navigation" (source above). Copyright © 2026 W3C® (MIT, ERCIM, Keio, Beihang).
- **Barrier:** The button takes focus back 10 milliseconds after losing it, so Tab never stays on Link 2.
- **Did the author publish the answer?** Yes. The rule marks this example "Failed" and explains it.
- **When testing:** Wait longer than 10 milliseconds after each Tab, or a script can press Enter on Link 2 before focus is taken back. The trap holds forward Tab. Shift+Tab from a fresh page load starts at Link 2.
- **Changes:**
  - The example is a fragment, so a doctype, html (lang), head, meta charset, a neutral title and body were put around it.
  - The links are placeholders (href="#"), so an added script shows the name of an opened link in an added #page-notice paragraph.

## 10. Three buttons (`three-buttons`)

- **Original title:** Focusable element has no keyboard trap via standard navigation (ACT rule a1b64e), Failed Example 2
- **Author:** ACT Rules Community Group (Anne Thyme Nørregaard, Carlos Duarte, Dagfinn Rømen, Geir Sindre Fossøy, Malin Øvrebø, Shadi Abou-Zahra, Stein Erik Skotkjerra, Tom Brunet)
- **Source:** <https://github.com/act-rules/act-rules.github.io/blob/9741a95ebe8921d568d1b69af73c1a2ed02532ef/_rules/focusable-no-keyboard-trap-standard-nav-a1b64e.md#L150-L158>
- **Licence:** W3C Software and Document Notice and License. Text: [act-rules-W3C-Software-and-Document.txt](LICENSES/act-rules-W3C-Software-and-Document.txt)
- **Notice:** This software or document includes material copied from or derived from "Focusable element has no keyboard trap via standard navigation" (source above). Copyright © 2026 W3C® (MIT, ERCIM, Keio, Beihang).
- **Barrier:** The first two buttons hand focus to each other 10 milliseconds after losing it, so Tab never stays on Button3.
- **Did the author publish the answer?** Yes. The rule marks this example "Failed" and explains it.
- **When testing:** Wait longer than 10 milliseconds after each Tab, or a script can press Enter on Button3 before focus is taken back. Repairing only the second button is enough for this task; the first button still traps Shift+Tab. Shift+Tab from a fresh page load starts at Button3.
- **Changes:**
  - The example is a fragment, so a doctype, html (lang), head, meta charset, a neutral title and body were put around it.
  - The buttons do nothing in the original, so an added script shows the name of a pressed button in an added #page-notice paragraph.

## 11. Goose survey question (`geese-question`)

- **Original title:** (empty in the original) "Do you like geese?", Record a goose sighting
- **Author:** Ministry of Justice
- **Source:** <https://github.com/ministryofjustice/record-a-goose-sighting/blob/a6cfa698ed1a6fee346191dd7c5c7e6e4493660f/app/views/steps/geese-liked.html>, <https://github.com/ministryofjustice/record-a-goose-sighting/blob/a6cfa698ed1a6fee346191dd7c5c7e6e4493660f/app/views/layout_unbranded.html>
- **Licence:** MIT, Copyright (C) 2014 Crown Copyright (Government Digital Service). Text: [moj-record-a-goose-sighting-MIT.txt](LICENSES/moj-record-a-goose-sighting-MIT.txt), [govuk-frontend-MIT.txt](LICENSES/govuk-frontend-MIT.txt)
- **Barrier:** The Continue button has `tabindex="-1"`, so Tab skips it. Pressing Enter on a radio button still submits the form, so this is an obstacle, not a complete block.
- **Did the author publish the answer?** Yes, on the [answers page](https://github.com/ministryofjustice/record-a-goose-sighting/blob/a6cfa698ed1a6fee346191dd7c5c7e6e4493660f/app/views/steps/answers.html): "You can still get past this page by pressing enter when on the radio buttons, but a user might not know this."
- **Other known problems:** The answers page also lists the empty page title, the radio buttons without a legend, and the pale hint text.
- **Changes:**
  - The Nunjucks page, its layout and the radio buttons were filled in by hand from the templates of GOV.UK Frontend 3.15.0.
  - The style sheet is the prototype's own unbranded.scss with GOV.UK Frontend 3.15.0 (the newest version its package.json allows; the repository has no lock file), limited to the components on this page.
  - Analytics, icons, jQuery and the framework script were left out; nothing on this page depends on them.
  - The form shows a line of text in an added #page-notice paragraph instead of being sent.

## 12. Dialog that asks for a name (`name-dialog`)

- **Original title:** Focusable element has no keyboard trap via standard navigation (ACT rule a1b64e), Passed Example 4
- **Author:** ACT Rules Community Group (Anne Thyme Nørregaard, Carlos Duarte, Dagfinn Rømen, Geir Sindre Fossøy, Malin Øvrebø, Shadi Abou-Zahra, Stein Erik Skotkjerra, Tom Brunet)
- **Source:** <https://github.com/act-rules/act-rules.github.io/blob/9741a95ebe8921d568d1b69af73c1a2ed02532ef/_rules/focusable-no-keyboard-trap-standard-nav-a1b64e.md#L89-L128>
- **Licence:** W3C Software and Document Notice and License. Text: [act-rules-W3C-Software-and-Document.txt](LICENSES/act-rules-W3C-Software-and-Document.txt)
- **Notice:** This software or document includes material copied from or derived from "Focusable element has no keyboard trap via standard navigation" (source above). Copyright © 2026 W3C® (MIT, ERCIM, Keio, Beihang).
- **Barrier:** None. This is the control page: focus moves in a loop inside the open dialog, and the dialog can be closed.
- **Did the author publish the answer?** Yes. The rule marks this example "Passed" and explains it.
- **Changes:**
  - The example is a fragment, so a doctype, html (lang), head, meta charset, a neutral title and body were put around it.
