import { setTimeout as wait } from "node:timers/promises";

export const bankOrigin = "https://agents-playground-app.onrender.com";
export const loginUrl = bankOrigin + "/app/login";
export const readyUrl = bankOrigin + "/api/bank/health/ready";

export function loginState(info) {
  if (info.url !== loginUrl) return "unexpected destination";
  if ([0, 502, 503, 504].includes(info.status)) return "loading";
  if (info.status !== 200) return "unavailable";
  if (!info.title.includes("Sandbox Bank")) return "identity missing";
  if (!info.controls || info.signup !== bankOrigin + "/app/signup")
    return "controls missing";
  return "ready";
}

export async function loginPage(page) {
  const deadline = Date.now() + 300000;
  const signal = (warming) => {
    if (process.connected && process.env.VIBIUM_CENTER === "1")
      process.send?.({ warming });
  };
  signal(true);
  try {
    await page.go(loginUrl).catch(() => {});
    let retry = Date.now() + 20000;
    let state = "loading";
    do {
      const info = await page
        .evaluate(() => {
          const visible = (selector) => {
            const e = document.querySelector(selector);
            return (
              !!e &&
              e.checkVisibility({
                visibilityProperty: true,
                opacityProperty: true,
              }) &&
              !e.disabled
            );
          };
          return {
            url: location.href,
            status:
              performance.getEntriesByType("navigation")[0]?.responseStatus,
            title: document.title,
            controls:
              visible("input[type=email][data-testid=login-email]") &&
              visible("input[type=password][data-testid=login-password]") &&
              visible("[type=submit][data-testid=login-submit]") &&
              visible("a[data-testid=login-signup-link]"),
            signup: document.querySelector("a[data-testid=login-signup-link]")
              ?.href,
          };
        })
        .catch(() => null);
      if (
        info &&
        !["about:blank", "chrome-error://chromewebdata/"].includes(info.url)
      ) {
        state = loginState(info);
        if (state === "ready") return;
        if (["unexpected destination", "unavailable"].includes(state))
          throw Error("Login page " + state + ".");
      }
      if (
        ["loading", "identity missing"].includes(state) &&
        Date.now() >= retry
      ) {
        await page.go(loginUrl).catch(() => {});
        retry = Date.now() + 20000;
      }
      await wait(1000);
    } while (Date.now() < deadline);
    throw Error(
      "Login page did not become ready within five minutes (" + state + ").",
    );
  } finally {
    signal(false);
  }
}

export async function readiness(page) {
  await page.go(readyUrl);
  const response = await page.evaluate(() => {
    const status =
      performance.getEntriesByType("navigation")[0]?.responseStatus;
    let ready = false;
    if (document.contentType === "application/json") {
      try {
        ready = JSON.parse(document.body.innerText).status === "ready";
      } catch {}
    }
    return { status, ready, url: location.href };
  });
  return (
    response.url === readyUrl &&
    response.status === 200 &&
    response.ready === true
  );
}
