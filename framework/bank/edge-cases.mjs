// Probe the existing fixed-value forms, with no fault injection.
// Each group branches once based on the browser's first response.
export const probes = [
  ["transfer", "25.00", true, "25.0", "25", true],
  ["transfer", "2.5e1", false, "250e-1", "25,00", false],
  ["transfer", "25.000", false, "25.0000", "25.00001", false],
  ["transfer", "25.001", false, "25.009", "-25", false],
  ["payment", "2027-01-15", true, "2027-1-15", "2027-01-15 ", false],
  ["payment", "2027-02-29", false, "2027-02-30", "2027-13-15", false],
];
export function branch(probe, accepted) {
  const [journey, value, valid, yes, no, nextValid] = probe;
  return {
    journey,
    value: accepted ? yes : no,
    valid: nextValid,
    after: value,
  };
}
export function evaluateInput(
  { journey, value, valid },
  { status, receipt, reload, feedback, editable },
) {
  const payment = journey === "payment";
  const label = payment ? "Payment" : "Transfer";
  const correct = payment
    ? "City Power · Checking · $40.00 once · 2027-01-15"
    : "Checking $475.00 Savings $125.00 Checking to Savings · USD · No fees Transfer complete. $25.00 transferred.";
  const rule = payment
    ? "Use the supported calendar date in YYYY-MM-DD format."
    : "Use a decimal dollar amount with at most two fractional digits.";
  if (![200, 400].includes(status) || (status === 200 && !receipt))
    throw Error("No reliable form outcome.");
  const accepted = status === 200;
  const expected = valid
    ? correct
    : "Reject the entry, explain the problem and allow a correction. " + rule;
  const actual = accepted
    ? "Submitted " +
      JSON.stringify(value) +
      ". Receipt: " +
      receipt +
      ". After reload: " +
      reload
    : "The form rejected " +
      JSON.stringify(value) +
      ". " +
      (feedback ||
        "The page was blank, with no explanation or way to edit the entry.");
  let reason;
  if (accepted !== valid)
    reason = accepted
      ? /e/i.test(value)
        ? "accepted scientific notation"
        : /^25\.000+$/.test(value)
          ? "accepted more than two decimal places"
          : "accepted an unsupported entry"
      : "rejected a supported entry";
  else if (accepted && (receipt !== correct || reload !== correct))
    reason = "showed an incorrect or unstable receipt";
  else if (!accepted && (!feedback || !editable))
    reason = "returned an error without a usable correction form";
  return {
    kind: reason ? "suspected" : "clean",
    name:
      label +
      " " +
      (reason || "handled " + JSON.stringify(value) + " as expected"),
    key: reason ? journey + "-edge-" + reason : undefined,
    expected,
    actual,
    impact: !accepted
      ? "A customer may be unable to correct the entry or tell whether it was saved."
      : "A customer may misunderstand which amount was submitted. Confirm the allowed input formats before filing a defect.",
    steps: [
      "Open the local " +
        label.toLowerCase() +
        " form with fault injection disabled.",
      "Enter " +
        JSON.stringify(value) +
        " and select " +
        (payment ? "Schedule payment." : "Transfer."),
      accepted
        ? "Compare the receipt before and after reload."
        : "Check the response for an explanation and a way to retry.",
    ],
  };
}
