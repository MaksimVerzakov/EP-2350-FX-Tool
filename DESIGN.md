# EP-2350 FX Tool: Design System

**Read this before you add a screen, a component or any styling.** Don't invent a look. The app already has one, and it is defined in code:

| What | Where | Use it as |
| --- | --- | --- |
| Colour tokens | `src/theme/tokens.ts` → CSS vars in `src/styles/te-theme.css` → Tailwind `te-*` colours in `tailwind.config.js` | `bg-te-ink`, `text-te-muted`, `border-te-rule/40` |
| Type scale and fonts | `tailwind.config.js` (`fontSize`, `fontFamily`) | `text-te-xs … text-te-lg`, `font-mono`, `font-te-bold` |
| Class recipes | `src/theme/recipes.ts` | `import { CARD, BTN_PRIMARY } from '../theme/recipes'` |
| 3D frames, grid, bevels | `src/styles/te-theme.css` (`.te-bevel-frame`, `.te-card-3d`, `.te-btn-3d`, `.te-grid-origin`) | via the recipes |
| Reference screens | `LibraryView.tsx` (page block, cards, header buttons), `SubmitPackDialog.tsx` (dialog, form), `HelpView.tsx` (text, sections) | copy their structure |

Tests in `test/run-test.mjs` (Suites 18–19) fail on off-system sizes, colours and radii, so a drifting change will not pass `npm test`.

---

## 1. The look in one paragraph

The look is Teenage Engineering hardware, drawn on graph paper:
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
6. **Use a recipe if one fits.** Extend it with size and layout classes (`${BTN_PRIMARY} h-8 px-3`). Don't retype it, and don't change its look in place.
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
| `text-te-sm` | 10.5px | Flat buttons, dialog messages, section plates, header plates |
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
- **Control heights:**
  - Small keys: 22px.
  - Mic keys: 26px.
  - Flat buttons: `h-8` in headers and cards, `h-[30px]` in dialogs.
  - Inputs: `h-[32px]`.
  - Dialog title strip: 24px.
- **Spacing:**
  - Block body: `p-4 sm:p-5`, with `gap-6` between sections.
  - Cards: `p-3`, `gap-2` to `gap-2.5`.
  - Dialog body: `px-5 py-4 gap-3`.

## 6. Recipes and how to compose them

All from `src/theme/recipes.ts`. Recipes set the look. You add size and layout.

| Recipe | Use for | Add |
| --- | --- | --- |
| `BLOCK` › `BLOCK_CARD` | A page-level panel (a tab's whole view) | children |
| `BLOCK_HEADER`, `BLOCK_TITLE` | The coloured bar on top of a block, with its title | buttons after the title |
| `SECTION_PLATE` | A numbered orange plate heading a section inside a page | |
| `CARD`, `CARD_TITLE` | A tile in a list or grid (pack, effect, guide card) | |
| `TEXT_BODY`, `TEXT_MUTED`, `TEXT_META`, `TEXT_MESSAGE` | Prose, secondary prose, meta lines, dialog and empty-state messages | |
| `LINK`, `TAG`, `CODE` | Inline link, label chip, inline code or URL | `TAG` + `bg-te-surface text-te-ink` or `bg-te-accent text-white` |
| `BTN_PRIMARY`, `BTN_SECONDARY`, `BTN_ACCENT` | Flat buttons: main, secondary, mic or replace action | `h-8 px-3` or `h-[30px] px-4`, + `BTN_DISABLED` if it can be disabled |
| `KEY`, `KEY_DARK`, `KEY_ICON` | 3D hardware keys on the FX card and mic | `h-[22px] px-2`; icon keys `w-[22px] h-[22px]`; `te-btn-3d--pressed` for on |
| `FIELD_LABEL`, `FIELD` | A form field: a label that wraps its input | `h-[32px]` (input) or `py-2` (textarea) |
| `DIALOG_BACKDROP`, `DIALOG_TITLE_BAR`, `DIALOG_TITLE`, `DIALOG_BODY` | Modal dialogs | see the skeleton below |

**One primary action per area.** Use `BTN_ACCENT` only for actions that write to the mic or replace data.

### A new page (tab)

```tsx
<div className={BLOCK}>
  <div className={BLOCK_CARD}>
    <div className={BLOCK_HEADER}>
      <h1 className={BLOCK_TITLE}>Samples</h1>
      <button type="button" className={`h-8 px-3 flex items-center gap-1.5 ${BTN_SECONDARY}`}>Import</button>
      <button type="button" className={`h-8 px-3 flex items-center gap-1.5 ${BTN_PRIMARY}`}>New</button>
    </div>
    <div className="flex flex-col gap-6 p-4 sm:p-5">
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <article className={CARD}>
          <h3 className={CARD_TITLE}>Name</h3>
          <span className={TEXT_META}>4 presets · by Teenage Engineering</span>
          <p className={TEXT_BODY}>Description…</p>
        </article>
      </section>
    </div>
  </div>
</div>
```

### A dialog

Copy `SubmitPackDialog.tsx`. It is the reference for:
- the 5px bevel behind the dialog (two skewed strips);
- the 24px orange title bar with screw heads;
- the `te-field` body and the right-aligned Cancel/Submit row;
- focus and Escape handling.

`PackConflictDialog.tsx` is the same shell with a choice of actions.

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
- **A new recurring pattern** (used in 2+ places): add a recipe to `recipes.ts` and a row in §6. Build it only from tokens and the type scale.
- **A new size:** don't. If the four text sizes really cannot work, change the scale in `tailwind.config.js` and the Suite 18 test together, and say why in the PR.

## 8. Exceptions (illustrations, not UI)

`MicDevice.tsx`, `DeviceConnector.tsx`, `Knob.tsx` and the EP/FX logo in `TopBanner.tsx` draw the hardware. They keep their own illustration colours as hex. Existing raw colours, `rounded-[1px]` badges and glows in `PresetLedger.tsx`, `TopBanner.tsx`, `SamplesPanel.tsx` and `Tooltip.tsx` are grandfathered. Suite 19b caps each file at today's count, so don't add new ones. When you remove some, lower the cap.

## 9. Before you open a UI PR

- [ ] Used recipes and tokens only. `npm test` passes (Suites 18–19 check sizes, colours, radii and shadows).
- [ ] Checked both themes (TING / FX switch, top left) and a phone width (375px).
- [ ] New interactive elements have `type="button"`, an accessible name, and visible hover and disabled states.
- [ ] Before/After screenshots on the `pr-assets` branch (see `AGENTS.md`).
