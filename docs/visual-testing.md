# Visual testing

[Repository overview](../README.md)

## Compare screens

Run `npm run visual` from the repository root. It opens the transfer, scheduled payment and currency preferences forms served by this repository on loopback. Each is rendered in headless Chrome at 1280 × 800 and 390 × 844 CSS pixels. The smaller viewport tests a narrow browser layout. It does not emulate a physical phone or run an Android app.

On the first run the tool captures six proposed references and renders each page again. Matching twice demonstrates that the rendering is repeatable. It does not establish that the initial design is correct.

Open the printed dashboard link. Expand **Unchanged pages** to inspect every reference. Each row links to the full reference, current screenshot and highlighted difference. Pink marks changed pixels.

## Review reference changes

1. Run `npm run visual:capture` to propose a new set after an intentional UI or browser change.
2. Review the six images and the reference ID printed in the terminal. Check that the page labels, text, controls and spacing are correct at both widths.
3. To approve the reviewed set, replace `REFERENCE_ID` in the command below with its exact ID.

```sh
npm run visual:approve -- REFERENCE_ID
```

4. Run `npm run visual` again to compare against the approved set.

References are local to the checkout under `artifacts/visual-references/`. A content hash covers the images and layout measurements. Approval moves a pointer to a verified set. Capturing a new candidate leaves the existing approval in effect for normal comparisons. Prior report folders contain independent image copies. A fresh clone needs its own reference review.

## Detection rules

- A pixel is marked when at least one RGBA channel differs by more than 16. At least 24 such pixels trigger an appearance finding even if element geometry is unchanged.
- The layout check compares visible headings, paragraphs, labels, inputs and buttons by tag and text. It checks movement over three pixels and intersections of more than one pixel on both axes between inputs and buttons.
- The runner flags document width exceeding viewport width by more than one pixel. When horizontal overflow adds a scrollbar, the comparison uses the common visible area for a height reduction of up to 24 pixels. Other image size mismatches interrupt the check.
- A changed browser user agent requires a new candidate. Font or operating system changes can also affect screenshots. Review differences before accepting a new reference.

## Validate the detector

`npm run visual:demo` checks the six original pages and then adds four isolated style changes. It hides the transfer button, overlaps the payment button and date input, moves the currency form and widens the mobile payment input. The changes exist only in the demo browser pages.

A successful demonstration returns exit 1 because the regression checks detected changes. Expect four confirmed simulation findings, six clean controls and zero test issues. An unexpected diagnosis is recorded as a test issue. Use `npm run visual` for a normal comparison.
