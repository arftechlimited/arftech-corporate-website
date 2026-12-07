declare module "cloudflare:node" {
  type CloudflareHttpServerHandler =
    | ((request: Request, env?: unknown, context?: unknown) => Promise<Response>)
    | {
        fetch(request: Request, env?: unknown, context?: unknown): Promise<Response>;
      };

  export function httpServerHandler(
    server: unknown,
  ): CloudflareHttpServerHandler;
  export function httpServerHandler(
    options: { port: number },
  ): CloudflareHttpServerHandler;
}
