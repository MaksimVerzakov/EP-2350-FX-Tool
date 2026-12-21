# EP-2350 FX Tool: Design System

**Read this before you add a screen, a component or any styling.** Don't invent a look. The app already has one, and it is defined in code:

| What | Where | Use it as |
| --- | --- | --- |
| Colour tokens | `src/theme/tokens.ts` → CSS vars in `src/styles/te-theme.css` → Tailwind `te-*` colours in `tailwind.config.js` | `bg-te-ink`, `text-te-muted`, `border-te-rule/40` |
| Type scale and fonts | `tailwind.config.js` (`fontSize`, `fontFamily`) | `text-te-xs … text-te-lg`, `font-mono`, `font-te-bold` |
| **UI components** | `src/components/ui/` | `import { Block, Button, Dialog } from './ui'`. **Start here.** |
| Class recipes | `src/theme/recipes.ts` | `import { CARD, TEXT_META } from '../theme/recipes'`, for parts with no component |
| 3D frames, grid, bevels | `src/styles/te-theme.css` (`.te-bevel-frame`, `.te-card-3d`, `.te-btn-3d`, `.te-grid-origin`) | through the components and recipes only |
| Reference screens | `LibraryView.tsx` (page, cards, search, sort, buttons), `SubmitPackDialog.tsx` (dialog, form), `HelpView.tsx` (text, sections, contents) | copy their structure |

**The order of preference is: a component, then a recipe, then tokens.** Never hand-build what a component already draws.

Tests in `test/run-test.mjs` (Suites 18–19b) fail on off-system sizes, colours, radii and shadows, on hand-built blocks or dialogs, and on hand-built 3D keys (`te-btn-3d` outside `src/components/ui`). A drifting change will not pass `npm test`.

---

## 1. The look in one paragraph

The look is Teenage Engineering hardware, drawn on graph paper:
- **Buttons:** every button is a 3D key that presses in: actions, hardware keys, one-of-many choices (with an LED dot) and clickable chips. No flat buttons.
- **Blocks:** flat panels with **square corners**, **1px dark outlines** and **no drop shadows**. Depth comes only from **45° extruded bevels**: 5px on page blocks and 3px on cards and keys.
- **Grid:** every block sits on a **25px background grid**.
- **Labels:** uppercase **IBM Plex Mono**, small and tracked out. Body prose is **TechnoType**.
- **Colour:** mostly neutral. **Teenage Engineering orange `#f15a22`** is the one accent: headers in FX, the main mic action and active states. Don't use it for decoration.
- **Themes:** **FX** (black, white and orange) and **TING** (deep green on cream). Every colour comes from a token, so a screen gets both themes for free.

## 2. Hard rules

1. **Colours: only `te-*` tokens.**
   - No hex values, no `[#...]` arbitrary colours, no stock Tailwind palette (`gray-500`, `blue-600`).
   - `text-white` is allowed on dark or accent fills, and `bg-transparent` is allowed.
   - Opacity modifiers on tokens are fine: `bg-te-edge/15`, `text-te-ink/80`.
2. **Text sizes: only `text-te-xs` (9px), `text-te-sm` (10.5px), `text-te-md` (12px) and `text-te-lg` (14px).**
   - No `text-sm`, `text-base` or `text-[13px]`.
   - The single exception is the 44px EP logo.
3. **Corners: square.**
   - No `rounded`, `rounded-md`, `rounded-lg` or `rounded-[…]`.
   - `rounded-full` is only for round things: LEDs, dots, screw heads, knobs.
   - `rounded-none` is allowed.
4. **No soft shadows.** No `shadow`, `shadow-md` or `drop-shadow`. Depth comes from the bevel classes. The exceptions are the existing LED glows and the tooltip's hard 2px offset.
5. **Theme switching goes through tokens, never `isTing ? '#..' : '#..'`.** If a role is missing, add a token (see §7).
6. **Use a component if one fits, then a recipe** (§6). Give it size and layout classes (`<Button className="h-8 px-3">`, `${CARD_TITLE} mb-1`). Don't retype its classes, and don't override its look (colour, border, font) from outside. If you need a new look, add a variant to the component.
7. **Labels, buttons, tabs, meta lines and numbers are uppercase `font-mono`.** Use `te-tabular` or `font-mono` for numbers that change.
8. **Outlines:**
   - `border-te-edge` for blocks, dialogs, buttons and fields.
   - `border-te-ink` for cards (it follows the theme).
   - `border-te-rule` for hairlines inside a card.

## 3. Colour tokens

Class prefix: `bg-`, `text-`, `border-`, `outline-`, `ring-`, `divide-`, `fill-`, `stroke-`. Values are listed for reference only; **never type them**.

| Token | Role | FX | TING |
| --- | --- | --- | --- |
| `te-accent` | Accent: Teenage Engineering orange, the same in both themes | `#f15a22` | `#f15a22` |
| `te-accent-hover` | Hover on accent fills | `#ff6b35` | `#ff6b35` |
| `te-accent-deep` | Accent 3D edges, pressed accent, error text | `#d14612` | `#d14612` |
| `te-edge` | Block outlines that stay black in both themes | `#141617` | `#141617` |
| `te-ink` | Primary ink: headings, body text, dark fills, themed outlines | `#141617` | `#00503a` |
| `te-ink-deep` | Darkest ink: 3D edges of dark buttons and toggle tracks | `#000000` | `#003828` |
| `te-ink-hover` | Hover on dark fills | `#232628` | `#00664a` |
| `te-ink-raised` | Raised dark control next to a dark field | `#232628` | `#003d2c` |
| `te-muted` | Secondary text: descriptions, counts, small print | `#73787a` | `#5b695e` |
| `te-header` | Block header bar: orange in FX, green in TING | `#f15a22` | `#00503a` |
| `te-header-deep` | 3D edge of the header | `#d14612` | `#003828` |
| `te-surface` | Card and block faces | `#ffffff` | `#f7f5ef` |
| `te-canvas` | Body of the FX card and MCP panel | `#eceeed` | `#f4f1ea` |
| `te-strip` | Bus switcher and modulation strips | `#eceeed` | `#e4dac5` |
| `te-face` | Grey module faces; hover on light buttons; disabled fill | `#e5e6e6` | `#e8e9e4` |
| `te-face-hover` | Hover on `te-face` | `#eeefef` | `#f0f1ec` |
| `te-control` | Faces of 3D keys | `#e4e5e4` | `#ece6d9` |
| `te-bevel` | Light 3D bevels, preset name plate | `#d8dad9` | `#dbd0b9` |
| `te-field` | Inset areas: code and URL boxes, dialog bodies, search box | `#f8f9f8` | `#ece6d9` |
| `te-rule` | Hairline dividers inside cards and menus | `#e2e4e2` | `#d8ceba` |
| `te-line` | Dashed placeholders, light borders | `#d2d5d2` | `#b2aca1` |
| `te-line-strong` | Disabled control outlines | `#c5c8c5` | `#cdc3ae` |
| `te-page` | Page background behind the blocks | `#abb5ba` | `#dbd0b9` |

For colours in JS (SVG `fill`), use `themeColor('ink', isTing)` from `src/theme/tokens.ts`.

## 4. Type

| Class | Size | Use for |
| --- | --- | --- |
| `text-te-xs` | 9px | Labels, key captions, values, tags, meta lines. The minimum size. |
| `text-te-sm` | 10.5px | Buttons, dialog messages, section plates, header plates |
| `text-te-md` | 12px | Body prose, card titles, block titles, form input text |
| `text-te-lg` | 14px | Page-level messages (rare) |

| Font | Class | Use for |
| --- | --- | --- |
| IBM Plex Mono | `font-mono` (+ `font-bold`) | All uppercase UI text: buttons, labels, tabs, meta, numbers |
| TechnoType Bold | default (`font-sans`) or `font-te-bold` | Body prose, card titles |
| TechnoType Medium | `font-te-medium` | Dialog and module title strips |
| TechnoType Regular | `font-te-regular` | EP logo, large messages. Never with `font-bold`: the font has no bold. |

Tracking: `tracking-wider` on mono labels and buttons, `tracking-tight` on TechnoType titles.

## 5. Geometry

- **Grid cell is 25px.** The page is `te-grid-origin max-w-[1056px]` (App.tsx). An outlined block of N cells is `N × 25 + 1` px, so both borders land on grid lines.
- **Bevels:**
  - Page blocks: `.te-bevel-frame`, 5px. The back face is on the grid and the front face floats up-left.
  - Cards: `.te-card-3d`, 3px.
  - Keys: `.te-btn-3d`, 3px. A key drops 3px and loses its bevel when pressed (`--pressed` or `--pressable:active`).
  - Knobs (`Knob.tsx`): a flat grey base ring on the panel and a coloured cap raised on a 3px 45° side. The cap's **footprint** (where its side meets the ring) is centred on the ring, so the top face sits 3px up-left of centre. **Knobs never press in**: the cap stays up while turned, so the perspective holds.
  - A raised edge must never be covered by the next row: give the row with the keys `relative z-10`, or 3px of padding below it.
- **Control heights:**
  - Small keys: 22px.
  - Mic keys: 26px.
  - Buttons: `h-8` in headers and cards, `h-[30px]` in dialogs.
  - Inputs: `h-[32px]`.
  - Dialog title strip: 24px.
- **Spacing:**
  - Block body: `p-4 sm:p-5`, with `gap-6` between sections.
  - Cards: `p-3`, `gap-2` to `gap-2.5`.
  - Dialog body: `px-5 py-4 gap-3`.

## 6. Components and recipes

### Components (`src/components/ui/`)

Components handle structure, look and behaviour (focus, Escape, aria). You pass content, the variant, and size or layout classes.

| Component | Use for | Key props |
| --- | --- | --- |
| `Block` | A page-level panel: a tab's whole view, the guide's contents and sections. Draws the 5px extruded frame, its face, and the header bar. | `title`, `titleAs` (`h1`/`h2`), `actions` (header buttons), `face` (`ledger`: themed outline, default; `panel`: always `te-edge`), `as`, `cardClassName`, `cardTestId`, `headerClassName`. Leave out `title` to draw a custom header (FX card). |
| `Button` | Every action button in headers, cards and dialogs: a 3D key with a 3px bevel that presses in, the same family as `Key`. Disabled styling is built in (grey, stays up). **Never hand-build a button.** | `variant`: `primary` (dark key, main action, one per area), `secondary` (default, light key: Cancel, Import, icon buttons), `accent` (orange key: writes to the mic, replaces or deletes data). Size in `className`: `h-8 px-3` (header, card), `h-[30px] px-4` (dialog), `w-8 h-8` (icon). |
| `Key` | 3D hardware keys that press in, on the FX card and the mic: preset and effect arrows, delete effect, ADD EFFECT, PLAY / STOP, sample keys. Disabled keys fade and can't be pressed (built in). | `variant`: `light`, `dark` (PLAY, ADD EFFECT), `accent` (orange: PLAY latched as STOP), `icon` (arrows: put adjacent keys side by side, with `pr-[3px] pb-[3px]` on the row for the bevel); `pressed` (latched on). Size: `h-[22px] px-2`, `h-[26px] px-3.5` (mic, ADD EFFECT), `w-[22px] h-[22px]` (icon). |
| `Card` | A tile inside a block (guide cards, sample slots). 3px extruded edge. | `as`, plus `className` for state outlines. Title it with `CARD_TITLE`. |
| `Tag` | Small outlined label chip. **A label only, never clickable:** a chip you can click (the guide's JUMP TO EFFECT) is a key (`KEY` on the link, `h-[22px] px-2`, with `gap-[7px]` between keys for the bevels). | `accent` for orange |
| `Dialog` | Every modal. Draws the dimmed backdrop, plate, orange title strip with screws, and body. Handles Escape. | `title`, `titleId`, `role` (`alertdialog` for must-answer questions), `onClose` (Escape), `closeButton` (× and a backdrop click), `onSubmit` (the face becomes a form), `width` (`max-w-[420px]` default, `max-w-[480px]` for forms), `describedBy`, `testId`, `bodyClassName`. Focus the first control yourself (ref + `useEffect`). |
| `Plate` | The floating 5px plate under Dialog and Toast, for a new kind of floating panel | `tone` (`accent`/`ink`, the title strip's bevel), `onSubmit`, width in `className` |
| `TextField`, `TextArea` | Labelled form inputs (label above, field below) | `label`, plus the normal input props; `ref` works |
| `SearchField` | One-line search box with an icon | `icon`, `aria-label`, input props |
| `Segmented` | Joined radio keys where one is on: BUS 1 / BUS 2, SAMPLE / MIC, the Library sort. The chosen key sits pressed with its LED lit orange. | `label`, `options` (`{ id, label, title? }`), `value`, `onChange`; `size`: `sm` (24px, hardware strips), `mic` (26px and tight, beside the mic drawing) or `md` (default, 32px, next to a field); `itemClassName` for a fixed key width (`w-[78px]`); `className` for position. |

### Recipes (`src/theme/recipes.ts`)

Recipes are class strings for parts that are just styled elements, and they are what the components are built from. Add size and layout around them.

| Recipe | Use for |
| --- | --- |
| `CARD_TITLE` | Card and empty-state titles |
| `TEXT_BODY`, `TEXT_MUTED`, `TEXT_META`, `TEXT_MESSAGE` | Prose, secondary prose, meta lines, dialog and empty-state messages |
| `LINK`, `CODE` | Inline link; inline code, URLs and file names |
| `SECTION_PLATE` | A numbered orange plate heading a section inside a page (the guide) |
| `CARD`, `TAG` | Card and tag looks, when a component cannot be used (e.g. a `<button>` card) |
| `BLOCK`, `BLOCK_CARD`, `BLOCK_PANEL`, `BLOCK_HEADER`, `BLOCK_TITLE` | Block internals. Use `<Block>`. |
| `BTN_PRIMARY`, `BTN_SECONDARY`, `BTN_ACCENT`, `BTN_DISABLED` | Button looks. Use `<Button>`, or these on a link styled as a button (`<a className={`h-8 px-3 ${BTN_SECONDARY}`}>`). |
| `KEY`, `KEY_DARK`, `KEY_ACCENT`, `KEY_ICON` | Key looks. Use `<Key>`, or these on a link that looks like a key (`<a className={`${KEY} h-[22px] px-2`}>`). |
| `KEY_CAP` | A key drawn as a label, not a control (the guide's numbered steps). Add `w-[22px] h-[22px]`. |
| `FIELD_LABEL`, `FIELD` | Field internals. Use `<TextField>` / `<TextArea>`. |
| `DIALOG_BACKDROP`, `DIALOG_TITLE_BAR`, `DIALOG_TITLE`, `DIALOG_BODY` | Dialog internals. Use `<Dialog>`. |

### A new page (tab)

```tsx
import { Block, Button, Card } from './ui';
import { CARD_TITLE, TEXT_BODY, TEXT_META } from '../theme/recipes';

<Block
  title="Samples"
  actions={
    <>
      <Button className="h-8 px-3 flex items-center gap-1.5">Import</Button>
      <Button variant="primary" className="h-8 px-3 flex items-center gap-1.5">New</Button>
    </>
  }
>
  <div className="flex flex-col gap-6 p-4 sm:p-5">
    <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[25px]">
      <Card as="article">
        <h3 className={CARD_TITLE}>Name</h3>
        <span className={TEXT_META}>4 presets · by Teenage Engineering</span>
        <p className={TEXT_BODY}>Description…</p>
        <Button variant="primary" className="h-8">Open</Button>
      </Card>
    </section>
  </div>
</Block>
```

A new tab also needs its path (`src/utils/viewRoute.ts`) and an app shell copy (`VIEW_PAGES` in `scripts/build-worker.mjs`).

### A dialog

```tsx
import { Button, Dialog, TextField } from './ui';
import { TEXT_MESSAGE } from '../theme/recipes';

const firstRef = useRef<HTMLInputElement>(null);
useEffect(() => firstRef.current?.focus(), []);

<Dialog title="RENAME PACK" titleId="rename-title" width="max-w-[480px]" onClose={onClose} closeButton onSubmit={save}>
  <p className={TEXT_MESSAGE}>Give the pack a new name.</p>
  <TextField ref={firstRef} label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
  <div className="flex justify-end gap-2 pt-1">
    <Button onClick={onClose} className="h-[30px] px-4">Cancel</Button>
    <Button type="submit" variant="primary" className="h-[30px] px-4">Save</Button>
  </div>
</Dialog>
```

`SubmitPackDialog.tsx` is a full form dialog. `PackConflictDialog.tsx` is an `alertdialog` with a choice of actions.

### Empty, loading and error states

- **Empty:** text in `CARD_TITLE` plus a `TEXT_META` hint.
- **Loading:** a `TEXT_META` line.
- **Errors in forms and dialogs:** `TEXT_MESSAGE` + `text-te-accent-deep` with `role="alert"`.
- **App-level feedback:** the toast (`useToast`), never `alert()`.

## 7. Adding something new

- **A new colour role:**
  1. Add it to `COLOR_TOKENS` in `tokens.ts`, with both themes.
  2. Add `--te-<name>` (RGB channels) to both theme blocks in `te-theme.css`.
  3. Map it in `tailwind.config.js`.
  4. Add a row to §3.

  Suite 19 checks all four agree.
- **A new recurring part** (used in 2+ places):
  - If it has structure or behaviour, add a component to `src/components/ui/`, export it from `ui/index.ts`, and add a row in §6.
  - If it is just a styled element, add a recipe to `recipes.ts` and a row in §6.

  Build both only from tokens, the type scale and existing recipes. Suite 19b fails if a component or recipe is missing from this file.
- **A new variant** (e.g. a danger button): add it to the component's variant map, not as classes at the call site.
- **A new size:** don't. If the four text sizes really cannot work, change the scale in `tailwind.config.js` and the Suite 18 test together, and say why in the PR.

## 8. Exceptions (illustrations, not UI)

`MicDevice.tsx`, `DeviceConnector.tsx`, `Knob.tsx` and the EP/FX logo in `TopBanner.tsx` draw the hardware. They keep their own illustration colours as hex. Existing raw colours, `rounded-[1px]` badges and glows in `PresetLedger.tsx`, `TopBanner.tsx`, `SamplesPanel.tsx` and `Tooltip.tsx` are grandfathered. Suite 19b caps each file at today's count, so don't add new ones. When you remove some, lower the cap.

## 9. Before you open a UI PR

- [ ] Used components, then recipes, then tokens. `npm test` passes (Suites 18–19b check sizes, colours, radii, shadows, and hand-built blocks, dialogs and 3D keys).
- [ ] Every clickable thing is a key: `Button` for actions, `Key` on the hardware, `Segmented` for one-of-many choices. Nothing clickable is flat, and nothing flat looks clickable.
- [ ] Checked both themes (TING / FX switch, top left) and a phone width (375px).
- [ ] New interactive elements have `type="button"`, an accessible name, and visible hover and disabled states.
- [ ] Before/After screenshots on the `pr-assets` branch (see `AGENTS.md`).
