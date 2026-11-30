(() => {
  "use strict";

  const form = document.getElementById("beta-form");
  if (!form) return;
  const button = form.querySelector("button[type=submit]");
  const errorEl = document.getElementById("signup-error");
  const statusEl = document.getElementById("signup-status");
  const offline = "Could not reach the server. Please check your connection and try again.";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;
    statusEl.hidden = true;
    button.disabled = true;
    button.textContent = "Sending…";
    try {
      const res = await fetch("/api/beta-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          email: form.email.value,
          firstName: form.firstName.value,
          consentBeta: form.consentBeta.checked,
          confirmAdult: form.confirmAdult.checked,
          website: form.website.value,
        }),
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (res.ok && data && data.ok === true) {
        form.reset();
        statusEl.textContent = typeof data.message === "string"
          ? data.message
          : "Thank you! We'll be in touch about the beta.";
        statusEl.hidden = false;
        return;
      }
      errorEl.textContent = data && typeof data.error === "string" ? data.error : offline;
      errorEl.hidden = false;
    } catch {
      errorEl.textContent = offline;
      errorEl.hidden = false;
    } finally {
      button.disabled = false;
      button.textContent = "Request beta access";
    }
  });
})();
