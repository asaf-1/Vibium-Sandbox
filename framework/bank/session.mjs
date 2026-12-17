import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { bankOrigin, loginPage } from "./connection.mjs";

export function disposableCustomer() {
  return {
    fullName: "Vibium Sandbox",
    email: "vibium-" + randomBytes(12).toString("hex") + "@example.test",
    password: "Vb7!" + randomBytes(16).toString("hex"),
  };
}
export const steps = [
  [
    "Register a disposable customer",
    "A new profile displays the generated customer identity.",
  ],
  ["Reload the profile", "The same customer remains signed in after reload."],
  [
    "Sign out and reopen the profile",
    "The protected page requires sign-in and hides the customer identity.",
  ],
  [
    "Sign back in",
    "The original customer's profile opens with the generated credentials.",
  ],
  [
    "End the session",
    "The profile remains protected after the final logout and reload.",
  ],
];

export function requireRoute(url, route) {
  if (url !== bankOrigin + "/app/" + route)
    throw Error("Unexpected bank destination.");
}

export async function sessionChecks(page, pass, task) {
  const customer = disposableCustomer();
  const find = (id) =>
    page.find({ css: '[data-testid="' + id + '"]' }, { timeout: 12000 });
  const guard = async (route) => requireRoute(await page.url(), route);
  const go = async (route) => {
    await page.go(bankOrigin + "/app/" + route);
    await guard(route);
  };
  async function enter(route, id, value) {
    const input = await find(id);
    await guard(route);
    await input.fill(value);
  }
  async function click(route, id) {
    const button = await find(id);
    await guard(route);
    await button.click();
  }
  async function identityVisible() {
    return page.evaluate(
      "(" +
        function (email) {
          return (
            document.body.innerText.includes(email) ||
            Array.from(document.querySelectorAll("input")).some(
              (el) => el.checkVisibility() && el.value === email,
            )
          );
        }.toString() +
        ")(" +
        JSON.stringify(customer.email) +
        ")",
    );
  }
  async function profile() {
    await page.waitForURL("/app/profile");
    await guard("profile");
    for (let i = 0; i < 60; i++) {
      if (await identityVisible()) {
        await guard("profile");
        return;
      }
      await wait(150);
    }
    throw Error("Profile identity was not visible.");
  }
  async function signedOut() {
    await find("signin-prompt");
    await guard("profile");
    if (await identityVisible()) throw Error("Identity still visible.");
  }
  async function logout() {
    await click("profile", "account-menu-trigger");
    await click("profile", "account-menu-logout");
    await signedOut();
  }
  let active = false;
  try {
    await loginPage(page);
    await click("login", "login-signup-link");
    await page.waitForURL("/app/signup");
    for (const field of ["fullName", "email", "password", "confirmPassword"]) {
      await enter(
        "signup",
        "signup-" + field,
        field === "confirmPassword" ? customer.password : customer[field],
      );
    }
    await guard("signup");
    const practice = await page.evaluate(() =>
      document
        .querySelector('[data-testid="signup-acceptTerms"]')
        ?.closest("form")
        ?.innerText.includes("Sandbox Bank is a practice site"),
    );
    if (!practice) throw Error("Practice acknowledgment missing.");
    await (await find("signup-acceptTerms")).set(true);
    active = true;
    await click("signup", "signup-submit");
    await profile();
    await pass(0);
    await page.reload();
    await profile();
    await pass(1);
    await logout();
    active = false;
    await go("profile");
    await signedOut();
    await pass(2);
    await loginPage(page);
    await enter("login", "login-email", customer.email);
    await enter("login", "login-password", customer.password);
    active = true;
    await click("login", "login-submit");
    await profile();
    await pass(3);
    if (task) {
      try {
        await task(page);
      } finally {
        await go("profile");
        await profile();
      }
    }
    await logout();
    active = false;
    await page.reload();
    await signedOut();
    await pass(4);
  } finally {
    if (
      active &&
      (await page.url().catch(() => "")) === bankOrigin + "/app/profile"
    )
      await logout().catch(() => {});
  }
}
