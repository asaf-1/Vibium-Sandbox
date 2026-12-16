// Known local simulations use human-readable explanations backed by scored evidence.
const templates = {
  transfer: {
    impact:
      "A customer could think they have more money available than they actually do.",
    steps: [
      "Start with $500 in Checking and $100 in Savings.",
      "Move $25 from Checking to Savings without fees.",
      "Compare both balances and reload the receipt.",
    ],
    expected:
      "Checking should show $475 and Savings $125. The total should remain $600.",
  },
  bill: {
    impact:
      "A customer relying on the saved date could pay a bill one day late.",
    steps: [
      "Open the one-time $40 City Power payment from Checking.",
      "Enter 2027-01-15 and select Schedule payment.",
      "Read the receipt and reload it.",
    ],
    expected: "The receipt should show January 15, 2027.",
  },
  currency: {
    impact:
      "A customer could misread the displayed balance. This check covers formatting only.",
    steps: [
      "Open display preferences with a balance of EUR 1234.56.",
      "Apply German format.",
      "Read the amount and reload the page.",
    ],
    expected: "The amount should read 1.234,56 €.",
  },
};
// The fixture supplies the scenario. Derive the observed result from the actual receipt.
function explain(row, journey) {
  if (journey === "transfer") {
    const { checking, savings, amount } = row.ledger;
    const total = (checking + savings) / 100;
    return {
      name:
        "A $" +
        amount / 100 +
        " transfer changes the combined balance from $600 to $" +
        total,
      actual:
        "Checking fell by $" +
        (50000 - checking) / 100 +
        ", but Savings received $" +
        (savings - 10000) / 100 +
        ". The combined balance changed from $600 to $" +
        total +
        ".",
    };
  }
  if (journey === "bill") {
    const date = row.receipt.split(" · ").at(-1);
    return {
      name: "Payment date changed from 2027-01-15 to " + date,
      actual:
        "The saved receipt shows " +
        date +
        (date === "2027-01-16" ? ", one day later than requested." : "."),
    };
  }
  if (journey === "currency")
    return {
      name: "German currency formatting shows " + row.receipt,
      actual:
        "The display shows " +
        row.receipt +
        " instead of using German number formatting.",
    };
  throw Error("Unknown fixture");
}
export function simulation(row, picture) {
  return {
    ...describe(row, picture),
    score: row.score,
    seeded: row.bug === true || row.variant === "planted",
  };
}
function describe(row, picture) {
  const journey = row.journey ?? "transfer";
  const source = row.journey
    ? row.mode + " · round " + row.round + " · case " + row.case
    : "Blind transfer · case " + row.id;
  const detail = row.journey ? row.receipt : row.finding.evidence;
  if (row.score === "clean")
    return {
      kind: "clean",
      source,
      name: journey + " control",
      actual: detail,
      picture,
    };
  if (["detected", "missed"].includes(row.score)) {
    const observed = explain(row, journey);
    return {
      ...templates[journey],
      ...observed,
      key: journey + "|" + observed.actual,
      kind: "confirmed",
      detail,
      source: source + " · " + row.score,
      picture,
    };
  }
  return {
    kind: "issue",
    source,
    name: journey + " verification",
    actual:
      row.score === "false alarm"
        ? "The explorer flagged a known clean control."
        : "The available evidence was insufficient to score this case.",
  };
}
