"use client";

/** Errors in the root layout itself: no providers are available, so the text is bilingual. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        <main role="alert">
          <h1>Algo ha fallado / Something went wrong</h1>
          <button type="button" onClick={reset}>
            Reintentar / Try again
          </button>
        </main>
      </body>
    </html>
  );
}
