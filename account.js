import { createAuthClient } from "https://esm.sh/@neon/auth";

const AUTH_URL = "https://ep-withered-bird-bgm1rpfi.neonauth.c-9.eu-central-1.aws.neon.tech/arftech_customer/auth";
const PLATFORM_API_URL = "https://arftech-platform-api-mc83.onrender.com";
const auth = createAuthClient(AUTH_URL);
const note = document.querySelector("#account-note");
const views = [...document.querySelectorAll(".account-view")];
const tabs = document.querySelector("#account-tabs");
let activeEmail = "";

function showNote(message, state = "") {
  note.textContent = message || "";
  note.dataset.state = state;
}
function showView(name) {
  views.forEach((view) => { view.hidden = view.id !== name + "-form" && view.id !== "signed-in-view"; });
  if (name === "signed-in") document.querySelector("#signed-in-view").hidden = false;
  tabs.hidden = !["signin", "signup"].includes(name);
  tabs.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === name)));
  showNote("");
}
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
function reportError(error) {
  const message = error?.message || error?.error?.message || "Something went wrong. Please try again.";
  showNote(message, "error");
}
async function syncCustomerIdentity() {
  const message = document.querySelector("#signed-in-message");
  let status = document.querySelector("#customer-api-status");
  if (!status) {
    status = document.createElement("p");
    status.id = "customer-api-status";
    status.className = "account-small";
    message.insertAdjacentElement("afterend", status);
  }
  status.textContent = "Checking your customer identity…";
  try {
    const tokenResult = await auth.token();
    if (tokenResult?.error) throw tokenResult.error;
    const token = tokenResult?.data?.token;
    if (typeof token !== "string" || !token) throw new Error("Customer token unavailable");
    const response = await fetch(PLATFORM_API_URL + "/api/customer/me", {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Customer API unavailable");
    const result = await response.json();
    if (!result?.customer?.id) throw new Error("Customer identity not returned");
    status.textContent = "Your customer identity is verified with ARFTECH Platform.";
    status.dataset.state = "success";
  } catch {
    status.textContent = "You are signed in. Your customer profile connection is still being prepared.";
    status.dataset.state = "pending";
  }
}
async function refreshSession() {
  try {
    const result = await auth.getSession();
    const user = result?.data?.user;
    if (user) {
      document.querySelector("#signed-in-message").textContent = "Signed in as " + user.email + ".";
      showView("signed-in");
      await syncCustomerIdentity();
    } else showView("signin");
  } catch { showView("signin"); }
}

tabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) showView(button.dataset.view);
});
document.querySelector("#signin-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; const data = formData(form);
  const submit = form.querySelector("button[type=submit]"); submit.disabled = true; showNote("Signing in…");
  try {
    const result = await auth.signIn.email({ email: data.email, password: data.password });
    if (result.error) throw result.error;
    await refreshSession();
    showNote("You are signed in.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#signup-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; const data = formData(form);
  const submit = form.querySelector("button[type=submit]"); submit.disabled = true; showNote("Creating your account…");
  try {
    const result = await auth.signUp.email({ name: data.name, email: data.email, password: data.password });
    if (result.error) throw result.error;
    activeEmail = data.email;
    document.querySelector("#verify-email").value = activeEmail;
    showView("verify");
    showNote("Account created. Enter the verification code sent to your email.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#verify-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Verifying your email…");
  try {
    const result = await auth.emailOtp.verifyEmail({ email: data.email, otp: data.otp });
    if (result.error) throw result.error;
    await refreshSession();
    showNote("Email verified successfully.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#show-forgot").addEventListener("click", () => showView("forgot"));
document.querySelector("#forgot-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Requesting a password reset code…");
  try {
    const result = await auth.emailOtp.sendVerificationOtp({ email: data.email, type: "forget-password" });
    if (result.error) throw result.error;
    document.querySelector("#reset-email").value = data.email;
    showView("reset");
    showNote("If the account is eligible, a reset code will be sent to its email address.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#reset-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = formData(event.currentTarget); const submit = event.currentTarget.querySelector("button");
  submit.disabled = true; showNote("Updating your password…");
  try {
    const result = await auth.emailOtp.resetPassword({ email: data.email, otp: data.otp, password: data.password });
    if (result.error) throw result.error;
    showView("signin");
    document.querySelector("#signin-email").value = data.email;
    showNote("Password updated. You can now sign in.", "success");
  } catch (error) { reportError(error); }
  finally { submit.disabled = false; }
});
document.querySelector("#signout-button").addEventListener("click", async () => {
  try { const result = await auth.signOut(); if (result.error) throw result.error; showView("signin"); showNote("You have signed out.", "success"); }
  catch (error) { reportError(error); }
});
refreshSession();
