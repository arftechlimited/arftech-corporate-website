(() => {
  const apiBase = document.querySelector('meta[name="arftech-api-base"]')?.content?.replace(/\/$/, "");
  const status = document.getElementById("account-status");
  const forms = document.getElementById("account-forms");
  const session = document.getElementById("account-session");
  const sessionEmail = document.getElementById("session-email");
  const tokenParams = new URLSearchParams(location.search);
  const actionToken = tokenParams.get("token");
  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  function message(text, isError=false) {
    status.textContent = text;
    status.classList.toggle("error", isError);
  }
  function showPanel(name) {
    ["login","register","reset","reset-confirm","verify"].forEach(key => {
      const panel = document.getElementById("panel-" + key);
      if (panel) panel.hidden = key !== name;
    });
    ["login","register"].forEach(key => {
      const tab = document.getElementById("tab-" + key);
      if (tab) {
        const active = key === name;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      }
    });
  }
  async function request(path, data) {
    if (!apiBase) throw new Error("The customer account service is not configured.");
    const response = await fetch(apiBase + "/customer" + path, {
      method: data === undefined ? "GET" : "POST",
      credentials: "include",
      headers: data === undefined ? { "Accept":"application/json" } : { "Accept":"application/json","Content-Type":"application/json" },
      body: data === undefined ? undefined : JSON.stringify(data)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || body.message || "We could not complete that request. Please try again.");
    return body;
  }
  async function refreshSession() {
    try {
      const result = await request("/me");
      forms.hidden = true; session.hidden = false;
      sessionEmail.textContent = result.customer.email;
    } catch {
      forms.hidden = false; session.hidden = true;
    }
  }
  async function submit(form, path, transform, successText) {
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = "Please wait…";
    try {
      const data = Object.fromEntries(new FormData(form).entries());
      await request(path, transform ? transform(data) : data);
      form.reset(); message(successText);
      return true;
    } catch (error) { message(error.message, true); return false; }
    finally { button.disabled = false; }
  }
  document.getElementById("tab-login").addEventListener("click", () => { showPanel("login"); message(""); });
  document.getElementById("tab-register").addEventListener("click", () => { showPanel("register"); message(""); });
  document.getElementById("show-reset").addEventListener("click", () => { showPanel("reset"); message(""); });
  document.getElementById("back-to-login").addEventListener("click", () => { showPanel("login"); message(""); });
  document.getElementById("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (await submit(event.currentTarget,"/login",null,"Signed in.")) await refreshSession();
  });
  document.getElementById("register-form").addEventListener("submit", async event => {
    event.preventDefault();
    const ok = await submit(event.currentTarget,"/register",null,"Account created. Check your email and follow the verification link before signing in.");
    if (ok) showPanel("login");
  });
  document.getElementById("reset-request-form").addEventListener("submit", async event => {
    event.preventDefault();
    await submit(event.currentTarget,"/password-reset/request",null,"If an account exists for that email, a password-reset link will be sent.");
  });
  document.getElementById("reset-confirm-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!actionToken) { message("This password-reset link is incomplete. Request a new one.",true); return; }
    const ok = await submit(event.currentTarget,"/password-reset/confirm",data=>({token:actionToken,password:data.password}),"Password updated. You can now sign in.");
    if (ok) { history.replaceState({}, "", location.pathname); showPanel("login"); }
  });
  document.getElementById("sign-out-button").addEventListener("click", async () => {
    try { await request("/logout",{}); message("You have signed out."); await refreshSession(); }
    catch(error) { message(error.message,true); }
  });

  if (tokenParams.has("token") && tokenParams.get("action") === "reset") {
    showPanel("reset-confirm");
  } else if (tokenParams.has("token")) {
    showPanel("verify");
    request("/verify-email",{token:actionToken}).then(result => {
      message(result.message || "Email verified. You can now sign in.");
      showPanel("login"); history.replaceState({}, "", location.pathname);
    }).catch(error => { message(error.message,true); showPanel("login"); });
  } else {
    showPanel("login");
    refreshSession();
  }
})();