import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const script = await readFile(new URL("../arftech-preferences.js", import.meta.url), "utf8");
const css = await readFile(new URL("../arftech-preferences.css", import.meta.url), "utf8");
const account = await readFile(new URL("../account.html", import.meta.url), "utf8");
const serviceCentre = await readFile(new URL("../customer-service-centre-20261204.js", import.meta.url), "utf8");
const pages = ["404.html","about.html","approach.html","contact.html","account.html","customer-dashboard-live.html","digital-services.html","index.html","privacy.html","services.html","store.html","unique-services.html"];

test("theme and language are independent persisted preferences", () => {
  assert.match(script, /arftech\.customer\.preferences\.v1/);
  assert.match(script, /preferences\.theme\s*=\s*link\.dataset\.themeOption/);
  assert.match(script, /preferences\.language\s*=\s*link\.dataset\.languageOption/);
  assert.match(script, /localStorage\.setItem/);
  assert.match(script, /\["system", "light", "dark"\]/);
  assert.match(script, /const defaults = \{ theme: "system", language: "en" \}/);
  assert.match(script, /\["system", "light", "dark"\]\.includes\(stored\.theme\)/);
  assert.match(script, /prefers-color-scheme/);
  assert.match(script, /data-theme-option="system"/);
  for (const code of ["en","fr","ha","yo","ig","ar"]) assert.match(script, new RegExp('\\["'+code+'",'));
});

test("Arabic sets document RTL and language changes are announced", () => {
  assert.match(script, /document\.documentElement\.dir\s*=\s*preferences\.language\s*===\s*"ar"\s*\?\s*"rtl"\s*:\s*"ltr"/);
  assert.match(script, /arftech:languagechange/);
});

test("preference controls mount independently of site navigation at the agreed bottom-left position", () => {
  assert.match(script, /host\.className\s*=\s*"arftech-preferences"/);
  assert.match(script, /document\.body\.append\(host\)/);
  assert.match(script, /data-theme/);
  assert.match(script, /data-language/);
  assert.match(css, /position:\s*fixed/);
  assert.match(css, /left:\s*max\(/);
  assert.match(css, /bottom:\s*max\(/);
  assert.doesNotMatch(css, /right:\s*max\(/);
});

test("preference layer does not write to customer, wallet, payment or transaction data", () => {
  assert.doesNotMatch(script, /fetch\s*\(|XMLHttpRequest|sendBeacon/);
});

test("all public and customer-facing pages load the shared preference assets", async () => {
  for (const path of pages) {
    const html = await readFile(new URL("../" + path, import.meta.url), "utf8");
    assert.match(html, /arftech-preferences\.css/, path + " must load preference CSS");
    assert.match(html, /arftech-preferences\.js/, path + " must load preference JS");
  }
});

test("customer commerce and service controls have translations in every supported language", () => {
  const phrases = ["Add to cart","Checkout","Delivery address","Payment method","Transaction history","Search products","Save changes"];
  for (const phrase of phrases) assert.ok(script.includes('"'+phrase+'"'), phrase+" source phrase must be defined");
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("    "+language+": {");
    assert.notEqual(start, -1, language+" dictionary must exist");
    const end = script.indexOf("\n    }", start);
    const dictionary = script.slice(start, end);
    for (const phrase of phrases) assert.ok(dictionary.includes('"'+phrase+'"'), language+" missing "+phrase);
  }
});

test("live service-centre, airtime, wallet and notification feedback is translated in all five languages", () => {
  const start = script.indexOf("const serviceFeedbackTerms = {");
  const end = script.indexOf("const originalText = new WeakMap()", start);
  assert.ok(start >= 0 && end > start, "service feedback dictionary must exist");
  const block = script.slice(start, end);
  const phrases = [
    "Checking current provider pricing…",
    "Provider catalogue price (not final charge):",
    "Live pricing unavailable. No request or charge was made.",
    "Live service pricing checked. No identity details were submitted and no wallet charge was made.",
    "Allow notifications",
    "You're all caught up. New company updates will appear here.",
    "Contact Customer Support on WhatsApp",
    "Checking airtime price…",
    "Review data purchase",
    "Wallet data could not be loaded",
    "Transaction history temporarily unavailable"
  ];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const match = block.match(new RegExp("\\n    "+language+": \\{([\\s\\S]*?)(?=\\n    (?:fr|ha|yo|ig|ar): \\{|\\n  \\};)"));
    assert.ok(match, language+" service feedback dictionary must exist");
    for (const phrase of phrases) assert.ok(match[1].includes('"'+phrase+'"'), language+" missing "+phrase);
  }
});

test("account history, notification consent and local-photo feedback have five-language coverage", () => {
  const start = script.indexOf("const accountRuntimeTerms = {");
  const end = script.indexOf("const originalText = new WeakMap()", start);
  assert.ok(start >= 0 && end > start, "account runtime dictionary must exist");
  const block = script.slice(start, end);
  const phrases = [
    "Never miss an ARFTECH update",
    "Get notified about new products, restocks, homepage announcements and useful platform updates. You can change your preferences at any time.",
    "Your phone or browser may ask you to confirm. Device alerts can only be enabled with your approval.",
    "Your profile photo is saved on this device for this account only. It has not been uploaded.",
    "The photo could not be read. Please choose another image.",
    "Order progress",
    "Payment confirmation, stock processing and dispatch are separate steps. Dispatch is shown only after ARFTECH records dispatch.",
    "Shopping transaction history",
    "No orders yet",
    "Transfer to this account to fund your ARFTECH Wallet. Your balance updates after Paystack confirms the payment."
  ];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const match = block.match(new RegExp("\\n    "+language+": \\{([\\s\\S]*?)(?=\\n    (?:fr|ha|yo|ig|ar): \\{|\\n  \\};)"));
    assert.ok(match, language+" account runtime dictionary must exist");
    for (const phrase of phrases) assert.ok(match[1].includes('"'+phrase+'"'), language+" missing "+phrase);
  }
});

test("wallet, airtime, data and account-session runtime statuses are translated in all five languages", () => {
  const start = script.indexOf("const accountFinancialTerms = {");
  const end = script.indexOf("for (const [language, terms] of Object.entries(accountFinancialTerms))", start);
  assert.ok(start >= 0 && end > start, "account financial dictionary must exist");
  const block = script.slice(start, end);
  const phrases = [
    "Wallet funding could not be started.",
    "That payment reference is not in the expected ARFTECH format.",
    "Your airtime purchase was successful.",
    "The airtime request was not completed. Your wallet reservation was released.",
    "Your data purchase was successful.",
    "The data purchase was not completed. Your wallet reservation was released.",
    "Your data request is still being confirmed. Do not submit another purchase.",
    "Your profile has been saved.",
    "Your password has been reset. Sign in with your new password.",
    "Your customer profile is ready."
  ];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const match = block.match(new RegExp('"' + language + '": \\{([\\s\\S]*?)\\n  \\}'));
    assert.ok(match, language+" financial dictionary must exist");
    for (const phrase of phrases) assert.ok(match[1].includes('"'+phrase+'"'), language+" missing "+phrase);
  }
});

test("language switching restores source phrases and observes live text updates", () => {
  assert.match(script, /const translated = dictionary\[phrase\] \? match\[1\] \+ dictionary\[phrase\] \+ match\[3\] : original/);
  assert.match(script, /const translated = dictionary\?\.\[original\] \|\| original/);
  assert.match(script, /characterData:\s*true/);
  assert.match(script, /record\.type === "characterData"/);
});

test("dark theme covers the main corporate, Store and customer account surfaces", () => {
  for (const selector of [".page-hero",".page-content",".policy-content",".detail-card",".contact-form-panel",".store-form-panel",".us-cat-panel",".welcome-finance-card",".welcome-balance-card",".airtime-quickbuy-panel",".footer"]) {
    assert.ok(css.includes(selector), "dark theme should style "+selector);
  }
  assert.match(css, /html\[data-arf-theme="dark"\]/);
});

test("translation observer avoids self-triggered loops and preserves app-updated text", () => {
  assert.match(script, /const lastAppliedText = new WeakMap\(\)/);
  assert.match(script, /node\.nodeValue !== lastAppliedText\.get\(node\)/);
  assert.match(script, /if \(node\.nodeValue !== translated\) node\.nodeValue = translated/);
});

test("runtime Store checkout and wallet messages are translated in every supported language", () => {
  for (const phrase of ["Update your shipping address","Open shopping cart","ARFTECH customer wallet","Wallet service is temporarily unavailable."]) {
    for (const language of ["fr","ha","yo","ig","ar"]) {
      const escaped = phrase;
      assert.match(script, new RegExp("Object\\.assign\\(translations\\."+language+",\\s*\\{[\\s\\S]*?"+escaped));
    }
  }
});


test("theme and language remain discreet text links with separate option menus", () => {
  assert.match(script, /data-theme-trigger/);
  assert.match(script, /data-language-trigger/);
  assert.match(script, /data-theme-options/);
  assert.match(script, /data-language-options/);
  assert.match(script, /themeLink\.textContent\s*=\s*labels\[preferences\.theme\]/);
  assert.match(script, /languageLink\.textContent\s*=\s*labels\.language/);
  assert.match(script, /aria-expanded/);
  assert.match(css, /\.arf-pref-control:hover \.arf-pref-menu/);
  const preferenceStyles = css.slice(0, css.indexOf("/* Consistent dark surfaces"));
  assert.match(preferenceStyles, /background:transparent/);
  assert.match(preferenceStyles, /box-shadow:none/);
  assert.match(preferenceStyles, /padding:0/);
});

test("dark theme preserves the promotional slider's authored backgrounds", () => {
  assert.doesNotMatch(css, /main:not\(\.store-page\) section:not\(\.hero\)/);
  for (const selector of [".intro", ".solutions", ".sectors", ".contact"]) {
    assert.ok(css.includes(selector), "dark theme should explicitly style " + selector);
  }
});


test("switching back to English restores original interface text", () => {
  assert.match(script, /const dictionary = translations\[language\] \|\| \{\}/);
  assert.match(script, /const translated = dictionary\[phrase\] \? match\[1\] \+ dictionary\[phrase\] \+ match\[3\] : original/);
});


test("dark theme protects checkout, wallet and identity-service dialog contrast", () => {
  for (const selector of [".store-checkout-dialog",".store-checkout-choice",".store-checkout-totals",".customer-service-dialog",".customer-profile-dialog",".service-centre-dialog",".customer-wallet-strip","#wallet-account-panel",".identity-service-item",".identity-service-review"]) {
    assert.ok(css.includes(selector), "dark theme should style "+selector);
  }
  assert.match(css, /\.store-checkout-note[\s\S]*?background:#302817/);
});


test("mobile preference controls clear the bottom-right PWA install action", () => {
  assert.match(css, /@media\s*\(max-width:\s*420px\)[\s\S]*?\.arftech-preferences\s*\{[\s\S]*?bottom:\s*max\(62px,calc\(env\(safe-area-inset-bottom\) \+ 58px\)\)/);
});


test("System follows the device by default; Light and Dark remain manual overrides", () => {
  assert.ok(script.includes('const defaults = { theme: "system", language: "en" }'));
  assert.ok(script.includes('preferences.theme === "system" && systemPrefersDark'));
  assert.ok(script.includes('preferences.theme = link.dataset.themeOption'));
  assert.ok(script.includes("prefers-color-scheme"));
  assert.ok(script.includes('data-theme-option="system"'));
});

test("shared corporate navigation and page headings are translated in every additional language", () => {
  const phrases = ["Home","About ARFTECH","Our approach","Services","Contact","Quick links","Open navigation","Close navigation","Technology for what comes next.","Designed with purpose. Built for possibility.","WHO WE ARE","WHAT WE DO","GET IN TOUCH"];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("Object.assign(translations."+language+", {");
    assert.notEqual(start, -1, language+" shared corporate translations must exist");
    const end = script.indexOf("});", start);
    const dictionary = script.slice(start, end);
    for (const phrase of phrases) assert.ok(dictionary.includes('"'+phrase+'"'), language+" missing "+phrase);
  }
});


test("critical live checkout, address, wallet and account feedback has translations in all supported languages", () => {
  const phrases = ["Your saved address is ready. Make any changes and save.","We could not load your saved address. You can still enter a new address.","Saving your address securely…","Your shipping address is saved and ready for checkout.","We could not save your address. Please try again.","Your cart is empty. Add products from the catalogue.","Checking free-delivery eligibility and calculating any delivery charge…","Delivery quote calculated. Review the amount and accept before payment.","Automatic delivery pricing is unavailable. No payment was taken.","Your order is already prepared. Complete or allow that checkout to expire before changing the cart.","We could not confirm the payment yet. Do not pay again; check this same order again shortly.","A confirmed ARFTECH Wallet payment receipt was not found for this order.","Wallet service is temporarily unavailable.","Preparing your secure Paystack checkout…","Wallet funding could not be started.","Your profile has been saved.","Profile could not be saved.","Your account was created. Enter the verification code sent to your email.","Signed in successfully."];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("Object.assign(translations."+language+", {", script.indexOf("Critical live checkout"));
    assert.notEqual(start, -1, language+" live feedback translations must exist");
    const end = script.indexOf("});", start);
    const dictionary = script.slice(start, end);
    for (const phrase of phrases) assert.ok(dictionary.includes(JSON.stringify(phrase)), language+" missing "+phrase);
  }
});


test("live service-centre pricing and identity-consent feedback is translated in every additional language", () => {
  const phrases = ["Add money to your wallet","Choose an amount, continue to Paystack, then verify your payment.","Checking current provider pricing…","Secure customer session is still loading. Please reopen this service.","Provider catalogue price (not final charge):","Live modification options not confirmed for this account.","Price or account eligibility not confirmed yet.","Live service pricing checked. No identity details were submitted and no wallet charge was made.","Live pricing unavailable. No request or charge was made.","Could not load provider pricing.","Browse approved Regular data plans","SME Data is a separate service and remains unavailable until ARFTECH approves and publishes its transaction policy. Regular data plans remain available below. No SME data request or wallet charge will be made.","Select a network and enter the recipient and amount.","Electricity and cable TV self-service options.","Education PINs and other supported education products.","Choose a self-service option or submit a request for an assisted identity service.","Prepaid and postpaid electricity tokens and bill payments.","Fee confirmation will appear after the live provider price is confirmed.","A single provider catalogue price is not available. You cannot proceed yet.","Verify your NIN details with your explicit consent.","Verify your BVN details with your explicit consent.","Choose an eligible NIN slip format after successful verification.","Requires your NIMC enrolment tracking ID.","Available options and fees depend on the supported banking pipeline."];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("Object.assign(translations."+language+", {", script.indexOf("Live service-centre pricing"));
    assert.notEqual(start, -1, language+" service-centre translations must exist");
    const end = script.indexOf("});", start);
    const dictionary = script.slice(start, end);
    for (const phrase of phrases) assert.ok(dictionary.includes(JSON.stringify(phrase)), language+" missing "+phrase);
  }
});


test("root accessibility attributes and application-updated labels are translated without observer loops", () => {
  assert.match(script, /root\.nodeType === Node\.ELEMENT_NODE/);
  assert.match(script, /const lastAppliedAttributes = new WeakMap\(\)/);
  assert.match(script, /current !== applied\[attr\]/);
  assert.match(script, /attributes: true/);
  assert.match(script, /attributeFilter: \["placeholder", "aria-label", "title"\]/);
  assert.match(script, /record\.type === "attributes"\) translateRoot\(record\.target\)/);
});


test("public-page accessibility labels and catalogue controls are translated in every additional language", () => {
  const phrases = ["ARFTECH home","ARFTECH emblem","Open navigation","Close navigation","Return to ARFTECH home","ARFTECH featured announcements","Promotional slider controls","Previous slide","Choose a featured slide","Show slide 1","Show slide 2","Show slide 3","Next slide","Pause automatic sliding","Enquire about software and digital platforms","Catalogue search, categories and recommendations","Search the product catalogue","Search products, brands or solutions…","Search products, brands or solutions","Product categories","Sort products","Selected item or what you need","Add specifications or any helpful details","Your name","At least 8 characters","Enter code","Open your customer profile to view or update your details","Your intelligent wallet","Financial and account overview","Back to networks","Airtime amount","Close service centre","Try airtime, data or store","Close profile","Customer dashboard"];
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("    "+language+": {");
    assert.notEqual(start, -1, language+" accessibility dictionary must exist");
    const end = script.indexOf(language === "ar" ? "\n    }\n  };" : "\n    },", start);
    assert.notEqual(end, -1, language+" accessibility dictionary must close");
    const dictionary = script.slice(start, end);
    for (const phrase of phrases) assert.ok(dictionary.includes(JSON.stringify(phrase)), language+" missing "+phrase);
  }
});

test("customer dashboard overview and airtime journey phrases are covered by every supported translation", () => {
  const phrases = [
    "Financial & activity overview",
    "Key figures and recent records from your account.",
    "Recent money in",
    "Recent money out",
    "Order records",
    "Wallet records",
    "Active requests",
    "Wallet statement & transaction records",
    "Orders & service request records",
    "Recent orders",
    "Loading your order history…",
    "Checking secure wallet service…",
    "1. Choose your network",
    "2. Choose amount",
    "3. Recipient phone number",
    "Review airtime purchase",
    "Confirm airtime purchase",
    "Please check the network, phone number and amount before proceeding.",
    "Yes, buy airtime"
  ];
  for (const language of ["fr", "ha", "yo", "ig", "ar"]) {
    const sections = script
      .split("Object.assign(translations." + language + ", {")
      .slice(1)
      .map(block => block.split("\\n  });")[0]);
    assert.ok(sections.length > 0, `translation sections exist for ${language}`);
    const section = sections.join("\\n");
    for (const phrase of phrases) {
      assert.ok(section.includes(JSON.stringify(phrase) + ":"), `${language} translates ${phrase}`);
    }
  }
});

test("customer account and Unique Services page copy is translated in every supported language", () => {
  const phrases = [
    "Restoring your secure ARFTECH session…",
    "Checking whether you are already signed in.",
    "Sign in or create your ARFTECH customer account. Use email and password or continue with Google. You can browse the Store and Services without signing in.",
    "YOUR ACCOUNT AT A GLANCE",
    "Loading verified balance…",
    "Posted transactions",
    "Figures update from your authenticated ARFTECH account. Money in/out reflects the transaction records loaded for this view, not an all-time accounting statement.",
    "Find the service you need. You will review details before any purchase.",
    "More ways to move.",
    "Travel, dining, learning and local services — thoughtfully connected in one place.",
    "What would you like to do?",
    "Book a Flight",
    "Plan Your Travel",
    "Discover Restaurants",
    "Digital Training & Certification",
    "Careers & Opportunities",
    "Find a Skilled Professional",
    "My Requests & Bookings",
    "These categories do not accept bookings, job applications, CV uploads or service requests yet. Existing digital products and services remain in ARFTECH Digital Services.",
    "Unique Services will be introduced in phases, beginning with carefully selected services and locations."
  ];
  for (const language of ["fr", "ha", "yo", "ig", "ar"]) {
    const start = script.lastIndexOf(`Object.assign(translations.${language}, {`);
    const end = script.indexOf("\n  });", start);
    assert.ok(start >= 0 && end > start, `customer page translations exist for ${language}`);
    const section = script.slice(start, end);
    for (const phrase of phrases) {
      assert.ok(section.includes(JSON.stringify(phrase) + ":"), `${language} translates ${phrase}`);
    }
  }
});

test("Arabic RTL customer layout mirrors dashboard navigation and account content", () => {
  for (const selector of [
    'html[dir="rtl"] .dash-sidebar',
    'html[dir="rtl"] .dash-nav a',
    'html[dir="rtl"] .dash-action',
    'html[dir="rtl"] .account-form',
    'html[dir="rtl"] .account-order-items'
  ]) assert.ok(css.includes(selector), "RTL rules include " + selector);
  assert.match(script, /document\.documentElement\.dir\s*=\s*preferences\.language\s*===\s*"ar"\s*\?\s*"rtl"\s*:\s*"ltr"/);
});

test("customer pages load refreshed shared language and theme assets", async () => {
  for (const path of ["unique-services.html", "store.html"]) {
    const html = await readFile(new URL("../" + path, import.meta.url), "utf8");
    assert.match(html, /arftech-preferences\.css\?v=20261226-system-theme/, path + " loads refreshed preference styles");
    assert.ok(/arftech-preferences\\.js\\?v=[^"\\s]+/.test(html), path + " loads refreshed preference translations");
  }
});


test("airtime and data sections omit explanatory copy without removing purchase controls", () => {
  assert.doesNotMatch(account, /Buy mobile airtime/);
  assert.doesNotMatch(account, /Purchase MTN, Airtel, Glo or 9mobile airtime using your available ARFTECH Wallet balance/);
  assert.doesNotMatch(account, /View current MTN, Airtel, Glo and 9mobile data bundles and their live prices/);
  assert.doesNotMatch(account, /Choose a network to browse its current plans/);
  assert.match(account, /id="airtime-purchase-form"/);
  assert.match(account, /id="data-catalogue-panel"/);
  assert.match(account, /id="data-purchase"/);
  assert.match(account, /id="airtime-purchase"/);
  assert.doesNotMatch(serviceCentre, /Choose MTN, Airtel, Glo or 9mobile to browse approved Regular data plans/);
  assert.match(serviceCentre, /if\(key==="airtime"\)/);
  assert.match(serviceCentre, /else if\(key==="data"\)/);
});


test("Store, checkout, wallet and account workflow copy is mapped across all five additional languages", () => {
  const phrases = ["Close share options","Close enquiry form","Close media viewer","Product images and videos","Catalogue temporarily unavailable.","Submit enquiry","Close checkout","Cancel Wallet payment","Update your shipping address","Add a new address","Choose state","Choose LGA","Order number","Quantity","Confirm delivery total","Allow notifications","Order progress","No orders yet","Add money to wallet","Verify a Payment","Continue to Paystack","Checking current provider pricing…","Refresh all networks","Save changes"];
  assert.ok(script.includes("const workflowTerms = {"), "workflow translation map must exist");
  const workflowStart = script.indexOf("const workflowTerms = {");
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const start = script.indexOf("    " + language + ": {", workflowStart);
    assert.ok(start >= 0, language + " workflow dictionary must exist");
    const nextStarts = ["fr","ha","yo","ig","ar"].map(x => script.indexOf("    " + x + ": {", start + 1)).filter(x => x > start);
    const next = nextStarts.length ? Math.min(...nextStarts) : script.indexOf("\n  };", start);
    const dictionary = script.slice(start, next);
    for (const phrase of phrases) assert.ok(dictionary.includes(JSON.stringify(phrase)), language + " missing workflow phrase: " + phrase);
  }});


test("remaining live account and notification feedback is translated in all five additional languages", () => {
  const phrases = ["Something went wrong. Please try again.","You're all caught up. New company updates will appear here.","Contact Customer Support on WhatsApp","Close notifications","Open notifications","ARFTECH notification invitation","Enabling…","We couldn't save your notification choice. Please try again.","Live modification options not confirmed for this account.","Preview confirmed — activation disabled","Copy is unavailable here. Use your phone's Share option.","Link copied. Paste it into your TikTok post or bio.","Copy the product link and paste it into TikTok."];
  const start = script.indexOf("const liveRuntimeTerms = {");
  assert.ok(start >= 0, "live runtime translation dictionary exists");
  const end = script.indexOf("\n  };", start);
  const block = script.slice(start, end);
  for (const language of ["fr","ha","yo","ig","ar"]) {
    const languageStart = block.indexOf(language + ": {");
    assert.ok(languageStart >= 0, language + " live runtime dictionary exists");
    const later = ["fr","ha","yo","ig","ar"].map(x => block.indexOf(x + ": {", languageStart + 1)).filter(x => x > languageStart);
    const languageEnd = later.length ? Math.min(...later) : block.length;
    const dictionary = block.slice(languageStart, languageEnd);
    for (const phrase of phrases) assert.ok(dictionary.includes(JSON.stringify(phrase)), language + " missing live runtime phrase: " + phrase);
  }
});
