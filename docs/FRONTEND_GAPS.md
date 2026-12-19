# Front-end API gaps

- The OpenAPI specs contain empty success-response schemas for several endpoints, including `GET /v1/tenant`, while
  `docs/FRONTEND_API.md` documents their response fields. Type generation cannot infer those response types from the
  specs; the frontend currently uses the documented tenant shape for session restoration. Add concrete response
  schemas to the OpenAPI contracts so generated client types cover these responses.
- The running auth service at `http://localhost:8001` does not list the documented
  `GET /v1/public/salons/{slug}` route in `/openapi.json` and returns `404` for that request. The response also omits
  `Access-Control-Allow-Origin` for `http://localhost:5173`, so the browser blocks the request. This prevents the
  public salon and customer entry screens from loading salon data in the current backend runtime. Expose the
  documented public-salon endpoint and allow the documented frontend origin in auth-service CORS; no backend files
  were changed.
