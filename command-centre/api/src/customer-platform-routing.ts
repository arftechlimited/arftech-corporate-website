const CUSTOMER_PLATFORM_EXACT_PATHS = new Set([
  "/api/store/guest-checkout",
  "/api/internal/store/delivery-queue",
  "/api/internal/store/orders",
  "/api/payments/paystack/webhook",
  "/api/paystack/webhook",
]);

/**
 * Keep the customer platform API isolated from Command Centre endpoints.
 * Only explicit customer, guest checkout, payment webhook, and guest/internal
 * order paths are sent over the Service Binding.
 */
export function isCustomerPlatformRequest(request: Request): boolean {
  const { pathname } = new URL(request.url);
  return (
    pathname === "/api/services/catalogue" ||
    pathname.startsWith("/api/customer/") ||
    CUSTOMER_PLATFORM_EXACT_PATHS.has(pathname) ||
    pathname.startsWith("/api/store/guest-orders/") ||
    pathname.startsWith("/api/internal/store/customer-orders/") ||
    pathname.startsWith("/api/internal/store/orders/")
  );
}
