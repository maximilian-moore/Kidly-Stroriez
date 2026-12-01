(() => {
  "use strict";

  const form = document.getElementById("login-form");
  const email = document.getElementById("login-email");
  const field = document.getElementById("login-password");
  const errorEl = document.getElementById("login-error");
  const button = form.querySelector('button[type="submit"]');

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    field.value = "";
    button.disabled = false;
    button.textContent = "Sign in";
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    button.disabled = true;
    button.textContent = "Signing in…";
    try {
      const entered = field.value;
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value, password: entered }),
      });
      if (res.ok) {
        window.location.assign("/app");
        return;
      }
      const body = await res.json().catch(() => ({}));
      showError(body.error || "Could not reach the server. Please try again.");
    } catch {
      showError("Could not reach the server. Please try again.");
    }
  });
})();
