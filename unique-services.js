(() => {
  const status = document.getElementById("us-provider-status");
  if (!status) return;

  const apiBase = "https://api.arftech.com.ng";
  const endpoints = [
    { path: "/public/services/catalogue", label: "Provider catalogue" },
    { path: "/public/services/data-plans", label: "Data plans" },
  ];

  const setStatus = (state, heading, detail) => {
    status.dataset.state = state;
    const strong = document.createElement("strong");
    strong.textContent = heading;
    const small = document.createElement("small");
    small.textContent = detail;
    const copy = status.querySelector("span:last-child");
    if (!copy) return;
    copy.replaceChildren(strong, small);
  };

  const check = async ({ path }) => {
    const response = await fetch(apiBase + path, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw new Error("catalogue_unavailable");
    const payload = await response.json();
    if (!payload || typeof payload !== "object") throw new Error("invalid_catalogue");
    return payload;
  };

  Promise.allSettled(endpoints.map(check)).then((results) => {
    const available = results.filter((result) => result.status === "fulfilled").length;
    if (available === endpoints.length) {
      setStatus(
        "connected",
        "Provider catalogue connection responding",
        "Catalogue and data-plan responses were received. Prices and purchase options remain hidden until provider fields and transaction handling are validated.",
      );
    } else if (available > 0) {
      setStatus(
        "unavailable",
        "Partial provider connection",
        "Some catalogue data could not be retrieved. This page remains in preview mode; no purchases are enabled.",
      );
    } else {
      setStatus(
        "unavailable",
        "Live provider connection not yet available",
        "The catalogue remains in preview mode while the secure provider connection is configured and tested.",
      );
    }
  }).catch(() => {
    setStatus(
      "unavailable",
      "Live provider connection not yet available",
      "The catalogue remains in preview mode while the secure provider connection is configured and tested.",
    );
  });
})();
