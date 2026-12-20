"use client"

/**
 * Last-resort screen if the root layout itself fails (rare).
 * It replaces the whole page, so it brings its own <html> and plain styles.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f6f4f0",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          color: "#1c1917",
          padding: 16,
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: "100%",
            background: "#fff",
            border: "1px solid #ece7df",
            borderRadius: 16,
            padding: 32,
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: 20, margin: 0 }}>Gaffers couldn&apos;t load</h1>
          <p style={{ color: "#6b645c", fontSize: 14, marginTop: 8 }}>
            Check your internet connection and try again. If it keeps happening, come back in a little while.
          </p>
          <button
            type="button"
            onClick={() => (navigator.onLine ? reset() : window.location.reload())}
            style={{
              marginTop: 20,
              height: 44,
              padding: "0 20px",
              borderRadius: 12,
              border: 0,
              background: "#1c1917",
              color: "#fff",
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {error?.digest && <p style={{ color: "#a8a29e", fontSize: 12, marginTop: 20 }}>Ref: {error.digest}</p>}
        </div>
      </body>
    </html>
  )
}
