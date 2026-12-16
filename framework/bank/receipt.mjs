// Compare the rendered receipt to validated rules before looking at the seed.
export function expectedReceipt(key, expected) {
  const dollars = (cents) => "$" + (cents / 100).toFixed(2);
  if (key === "transfer") {
    if (expected.checkingCents + expected.savingsCents !== expected.totalCents)
      throw Error("Inconsistent transfer total.");
    return (
      "Checking " +
      dollars(expected.checkingCents) +
      " Savings " +
      dollars(expected.savingsCents) +
      " Checking to Savings · USD · No fees Transfer complete. $25.00 transferred."
    );
  }
  if (key === "payment")
    return [
      expected.payee,
      expected.account,
      dollars(expected.amountCents) + " once",
      expected.date,
    ].join(" · ");
  if (key === "currency") return expected.display;
  throw Error("Missing local receipt comparator.");
}

export function receiptResult(expected, first, replay) {
  const mismatch = first.observed !== expected || first.reloaded !== expected;
  return {
    mismatch,
    reproduced: Boolean(
      mismatch &&
      replay &&
      first.observed === replay.observed &&
      first.reloaded === replay.reloaded,
    ),
  };
}
