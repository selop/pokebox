import { trace } from '@opentelemetry/api'

// The tracing SDK is heavy and only useful with a collector, so it lives in its
// own chunk and is fetched only when one is configured, without holding up the
// app. Until it registers, spans from `tracer` are no-ops (the API's proxy
// tracer picks the real provider up once it's there).
if (import.meta.env.VITE_OTEL_COLLECTOR_URL) {
  void import('./telemetrySdk')
}

export const tracer = trace.getTracer('pokebox-web')
