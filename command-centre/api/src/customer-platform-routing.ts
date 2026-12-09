const CUSTOMER_PLATFORM_EXACT_PATHS = new Set([
  "/api/health",
  "/api/services/catalogue",
  "/api/store/guest-checkout",
  "/api/store/checkout/status",
  "/api/internal/store/delivery-queue",
  "/api/internal/store/orders",
  "/api/payments/paystack/webhook",
  "/api/paystack/webhook",
]);

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

/**
 * Keep the customer platform API isolated from Command Centre endpoints.
 * The automatic guest delivery quote stays on the Command Centre Worker,
 * which obtains the quote and calls the platform's protected internal route.
 */
export function isCustomerPlatformRequest(request: Request): boolean {
  const { pathname } = new URL(request.url);
  return (
    pathname.startsWith("/api/customer/") ||
    CUSTOMER_PLATFORM_EXACT_PATHS.has(pathname) ||
    new RegExp("^/api/store/guest-orders/" + UUID + "$", "i").test(pathname) ||
    new RegExp("^/api/store/guest-orders/" + UUID + "/paystack/(initialize|verify)$", "i").test(pathname) ||
    new RegExp("^/api/internal/store/customer-orders/" + UUID + "/(reconcile-stock|delivery-quote)$", "i").test(pathname) ||
    new RegExp("^/api/internal/store/orders/" + UUID + "/(reconcile-stock|delivery-quote)$", "i").test(pathname)
  );
}
