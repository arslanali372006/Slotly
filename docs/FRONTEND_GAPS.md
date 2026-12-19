# Front-end API gaps

- The OpenAPI specs contain empty success-response schemas for several endpoints, including `GET /v1/tenant`, while
  `docs/FRONTEND_API.md` documents their response fields. Type generation cannot infer those response types from the
  specs; the frontend currently uses the documented tenant shape for session restoration. Add concrete response
  schemas to the OpenAPI contracts so generated client types cover these responses.
