# Outside review pages

These pages come from an outside review of the second engine version. Most were
written to expose a known weakness, and the repair code was changed while
looking at them. They are development material and never independent evidence.

The reviewer wrote the pages and the `seeded` lists. Pages without a workflow
of their own were given a short one here so that the replay has something to
check: `apg-tabs`, `clean-form`, `click-outside`, `self-focus`,
`timestamp-clean`, `scroll-terms`, `fade-menu`, `child-hover` and
`field-names`. A page with an empty `seeded` list is accessible as written and
must come back unchanged.

Left out: `click-outside-2` and `click-outside-80` repeat `click-outside` at
other sizes, `root-625` has no control to operate, and `external-script`,
`shadow-card` and `dblclick-files` cannot be judged without a person. The
browser tests cover that last kind.

Run from `web/`:

```sh
pnpm bench --group review
```
