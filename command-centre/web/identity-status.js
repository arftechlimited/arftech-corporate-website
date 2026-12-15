// Independent identity bootstrap: keep the connection indicator accurate even
// if the larger dashboard bundle fails during startup.
(async function commandCentreIdentityBootstrap() {
  const title = document.getElementById("connectionTitle");
  const message = document.getElementById("connectionText");
  const status = document.getElementById("connectionStatus");
  const dot = document.querySelector(".connection-dot");

  try {
    const response = await fetch("/api/me", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    const identity = await response.json().catch(() => null);

    if (
      !response.ok ||
      !identity ||
      typeof identity.subject !== "string" ||
      !Array.isArray(identity.roles)
    ) {
      throw new Error("identity_not_authenticated");
    }

    if (title) title.textContent = "Secure session active";
    if (message) {
      message.textContent = "Identity service connected. Your organisation role has been verified.";
    }
    if (status) {
      status.textContent = "AUTHENTICATED";
      status.style.color = "#a5d6a7";
    }
    if (dot) dot.style.background = "#8fc99a";
  } catch (_) {
    if (title) title.textContent = "Secure sign-in required";
    if (message) {
      message.textContent = "The identity service did not confirm an active browser session. The connection check has completed.";
    }
    if (status) {
      status.textContent = "SIGN-IN REQUIRED";
      status.style.color = "";
    }
    if (dot) dot.style.background = "";
  }
})();
