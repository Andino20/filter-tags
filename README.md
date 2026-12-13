# quartz-dm-filter

A [Quartz 5](https://quartz.jzhao.xyz) plugin that keeps DM-only content of a tabletop campaign wiki
off the published site: whole pages and single sections of a note. Hidden content leaves no trace in
the rendered pages, search (`contentIndex.json`), the graph, the explorer, backlinks, tag pages, RSS or
the sitemap, and links to hidden pages turn into plain text.

## Marking DM-only content

### Whole pages: the `dm` tag

```md
---
tags: [npc, dm]
---
```

Nested tags count too (`dm/arc1`). An inline `#dm` in the body of a note (outside a heading, see below)
also makes Quartz tag the whole page, so it hides the page as well.

### Sections

**Callouts**: a `[!dm]` callout is removed with everything in it (foldable `[!dm]-` / `[!dm]+` too, and
nested inside other callouts). In Obsidian it still shows as a callout for you.

```md
> [!dm] What is really going on
> The mayor is the cult leader.
```

**Headings**: a heading carrying the `#dm` tag hides itself and everything below it up to the next heading
of the same or a higher level.

```md
## The truth #dm

Hidden...

### Details

...also hidden

## Shops

Visible again.
```

**Markers**: everything between the two markers is removed. The markers are HTML comments, so Obsidian's
reading view does not show them. They can be nested.

```md
<!-- dm-start -->

Anything, across several paragraphs, lists, headings...
<!-- dm-end -->
```

Markers and headings inside fenced code blocks are ignored. A `dm-start` without its `dm-end` fails the
build (see `failOnUnclosedMarker`), so a typo cannot leak the rest of a note.

Sections are removed from the Markdown source before Quartz parses it. Links, tags, block ids and headings
inside a hidden section therefore never exist on the site: a page linked only from hidden sections gets no
backlink, and the table of contents does not list hidden headings.

## Installation

```sh
npx quartz plugin add github:<you>/quartz-dm-filter
```

or in `quartz.config.yaml`:

```yaml
plugins:
  - source: github:<you>/quartz-dm-filter
    enabled: true
    order: 65 # after the built-in links step (60); this is the default
    options:
      tag: dm
```

The package is both a transformer (`DmContentTransformer`, which removes sections and unlinks hidden
pages) and a filter (`DmPageFilter`, which drops hidden pages). Both read the same options.

## Options

| Option                 | Default      | Description                                                                                                                             |
| ---------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `tag`                  | `"dm"`       | Tag that hides a page (frontmatter `tags`) or a heading section (`## X #dm`). Case-insensitive.                                         |
| `calloutTypes`         | `["dm"]`     | Callout types that are removed.                                                                                                         |
| `startMarker`          | `"dm-start"` | Name in the start marker `<!-- dm-start -->`.                                                                                           |
| `endMarker`            | `"dm-end"`   | Name in the end marker `<!-- dm-end -->`.                                                                                               |
| `unlinkHiddenPages`    | `true`       | Turn links to hidden pages into plain text and remove embeds (`![[...]]`) of them. They are always left out of backlinks and the graph. |
| `failOnUnclosedMarker` | `true`       | Fail the build on a `dm-start` without its `dm-end`. With `false`, the rest of the note is hidden.                                      |

## Caveats

- **Attachments**: images and other files embedded only in DM notes are still copied to the site by
  Quartz's asset emitter. Keep DM-only attachments in a folder listed in `configuration.ignorePatterns`.
- **The vault itself**: this plugin only controls the generated site. If your vault or Quartz repository
  is public (e.g. on GitHub), the DM notes are public there.
- **Link text**: a link to a hidden page keeps its text (`[[Secret Cult]]` shows "Secret Cult"). Write
  such mentions inside a hidden section if the name itself is a spoiler.
- Check a build before sharing it, e.g. by searching the `public/` folder for a word from a secret.

## Development

```sh
npm install
npm run check   # typecheck, lint, format, tests
npm run build   # dist/
```
