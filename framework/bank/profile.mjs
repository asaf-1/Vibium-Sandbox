import transfer from "./features/transfer.json" with { type: "json" };
import payment from "./features/payment.json" with { type: "json" };
import currency from "./features/currency.json" with { type: "json" };
import { controls, formActions } from "./controls.mjs";

// Explicit registration keeps downloaded contracts out of the execution path.
export const bankProfile = {
  environment: "local synthetic bank",
  guidance:
    "Return monetary amounts as integer cents, the date as YYYY-MM-DD, and a normal space before the euro sign. Indicate whether the receipt must persist after reload.",
  features: [transfer, payment, currency].map((feature) => ({
    ...feature,
    actions: formActions(controls[feature.key]),
  })),
  guides: {
    common: ["runbooks/bank-overview.md"],
    explore: ["runbooks/bank-exploration.md"],
    verify: ["runbooks/bank-bug-verification.md"],
  },
  excerpt(file, text) {
    if (file.endsWith("bank-exploration.md"))
      return text.split("## Choose an available runner")[0];
    if (file.endsWith("bank-bug-verification.md"))
      return (
        text.split("## Select the regression")[0] +
        "\n" +
        (text.split("## Decide")[1] ?? "")
      );
    return text;
  },
};
