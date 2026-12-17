export function inspect({ width, scroll, controls }) {
  const issues = [];
  if (scroll > width + 1)
    issues.push(
      "Page extends " + (scroll - width) + " pixels past the viewport.",
    );
  for (const [i, a] of controls.entries()) {
    if (!a.visible) {
      issues.push(a.id + " is missing or hidden.");
      continue;
    }
    if (a.left < -1 || a.right > width + 1)
      issues.push(a.id + " extends outside the viewport.");
    for (const b of controls.slice(i + 1)) {
      if (!b.visible) continue;
      if (
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
      )
        issues.push(a.id + " overlaps " + b.id + ".");
    }
  }
  return issues;
}
export function measure() {
  const signup = location.pathname === "/app/signup";
  const ids = signup
    ? [
        "signup-fullName",
        "signup-email",
        "signup-password",
        "signup-confirmPassword",
        "signup-submit",
      ]
    : ["login-email", "login-password", "login-submit", "login-signup-link"];
  return {
    width: innerWidth,
    scroll: document.documentElement.scrollWidth,
    controls: ids.map((id) => {
      const el = document.querySelector('[data-testid="' + id + '"]');
      if (!el) return { id, visible: false };
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return {
        id,
        visible:
          el.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }) &&
          right > left &&
          bottom > top,
        left,
        top,
        right,
        bottom,
      };
    }),
  };
}
