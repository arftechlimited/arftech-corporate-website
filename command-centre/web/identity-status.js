// One shared identity request drives both the connection banner and dashboard access.
// app.js awaits this promise before deciding whether to expose the authenticated workspace.
window.__arftechIdentityPromise = (async function commandCentreIdentityBootstrap() {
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
    if (!response.ok || !identity || typeof identity.subject !== "string" || !Array.isArray(identity.roles)) {
      throw new Error("identity_not_authenticated");
    }
    if (title) title.textContent = "Secure session active";
    if (message) message.textContent = "Identity service connected. Your organisation role has been verified.";
    if (status) { status.textContent = "AUTHENTICATED"; status.style.color = "#a5d6a7"; }
    if (dot) dot.style.background = "#8fc99a";

    // Apply the verified session to the visible shell immediately. This is a
    // presentation bootstrap only; every protected API continues to enforce roles.
    const signIn = document.getElementById("signInLink");
    const signOut = document.getElementById("signOutButton");
    const notifications = document.getElementById("notificationTrigger");
    const avatar = document.getElementById("userAvatar");
    if (signIn) signIn.hidden = true;
    if (signOut) signOut.hidden = false;
    if (notifications) notifications.hidden = false;
    if (avatar) {
      avatar.textContent = String(identity.subject || "A").slice(0, 1).toUpperCase();
      avatar.setAttribute("aria-label", "Authenticated user");
    }
    const roles = identity.roles;
    const isAdmin = roles.includes("super_admin");
    const isLeader = isAdmin || roles.includes("executive");
    document.querySelectorAll(".admin-only").forEach(el => { el.hidden = !isAdmin; });
    document.querySelectorAll(".pricing-only,.customer-addresses-only").forEach(el => { el.hidden = !isAdmin; });
    document.querySelectorAll(".audit-only,.readiness-only,.report-only").forEach(el => { el.hidden = !isLeader; });
    document.querySelectorAll(".store-fulfilment-only").forEach(el => {
      el.hidden = !roles.some(role => ["super_admin", "executive", "division_lead", "staff"].includes(role));
    });
    window.dispatchEvent(new CustomEvent("arftech:identity-verified", { detail: { roles } }));
    return identity;
  } catch (_) {
    if (title) title.textContent = "Secure sign-in required";
    if (message) message.textContent = "The identity service did not confirm an active browser session. The connection check has completed.";
    if (status) { status.textContent = "SIGN-IN REQUIRED"; status.style.color = ""; }
    if (dot) dot.style.background = "";
    return null;
  }
})();
