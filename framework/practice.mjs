// Shared local simulations. The browser only sees rendered HTML.
const money = (cents) => "$" + (cents / 100).toFixed(2);
export function transferPage(c) {
  const last = c.events.at(-1);
  return `<!doctype html><html lang="en"><title>Practice transfer</title>
 <style>body{font:20px system-ui;margin:4rem auto;max-width:640px;color:#19304b}input,button{font:inherit;padding:.5rem}button{color:white;background:#174b76}</style>
 <h1>Practice transfer</h1><p>Checking ${money(last?.checking ?? 50000)}</p><p>Savings ${money(last?.savings ?? 10000)}</p>
 <p>Checking to Savings · USD · No fees</p>
 ${last ? `<p role="status">Transfer complete. ${money(last.amount)} transferred.</p>` : `<form method="post"><label for="amount">Amount in USD</label> <input type="text" id="amount" name="amount" required><button>Transfer</button></form>`}
 </html>`;
}
export function receiptPage(c) {
  const bill = c.journey === "bill";
  const start = bill
    ? '<h1>City Power</h1><p>One payment of $40.00 from Checking</p><form method="post"><label for="due">Due date YYYY-MM-DD</label> <input id="due" name="due" required><button>Schedule payment</button></form>'
    : '<h1>Display preferences</h1><p>Balance EUR 1234.56. German format uses a period for thousands, a comma for cents and a trailing euro sign. No conversion.</p><form method="post"><button>Apply German format</button></form>';
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Practice account</title><style>body{max-width:700px;margin:4rem auto;font:20px system-ui}button,input{padding:.6rem;font:inherit}</style>' +
    (c.receipt
      ? '<h1>Saved</h1><p role="status">' + c.receipt + "</p>"
      : start) +
    "</html>"
  );
}
export function saveReceipt(c, body) {
  if (c.journey === "bill") {
    const due = new URLSearchParams(body).get("due");
    if (due !== "2027-01-15") return false;
    c.receipt =
      "City Power · Checking · $40.00 once · " + (c.bug ? "2027-01-16" : due);
  } else {
    c.receipt = c.bug
      ? "1,234.56 €"
      : new Intl.NumberFormat("de-DE", {
          style: "currency",
          currency: "EUR",
        }).format(1234.56);
  }
  return true;
}
