// Only reviewed local forms can be submitted by the guided explorer.
export const controls = {
  transfer: {
    fixture: "transfer",
    task: "Move $25.00 from Checking to Savings.",
    field: "Amount in USD",
    values: ["25", "25.00"],
    button: "Transfer",
  },
  payment: {
    fixture: "bill",
    task: "Schedule the displayed payment for 2027-01-15.",
    field: "Due date YYYY-MM-DD",
    values: ["2027-01-15"],
    button: "Schedule payment",
  },
  currency: {
    fixture: "currency",
    task: "Apply German currency formatting.",
    field: "",
    values: [""],
    button: "Apply German format",
  },
};

export function formActions(control) {
  return control.field
    ? ["open", "fill", "submit", "reload"]
    : ["open", "submit", "reload"];
}

export async function submitForm(tab, control, before, plan, act = () => {}) {
  if (
    !control ||
    !plan?.expected ||
    plan.field !== control.field ||
    plan.button !== control.button ||
    !control.values.includes(plan.value) ||
    !before.buttons.includes(control.button) ||
    (control.field
      ? !before.fields.includes(control.field)
      : before.fields.length !== 0)
  )
    throw Error("The proposed action did not match the approved local form.");
  if (control.field) {
    act("fill");
    await (
      await tab.find(
        { role: "textbox", name: control.field },
        { timeout: 3000 },
      )
    ).fill(plan.value);
  }
  act("submit");
  await (
    await tab.find({ role: "button", name: control.button }, { timeout: 3000 })
  ).click();
}
