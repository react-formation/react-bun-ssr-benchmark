import "./globals.css";

export const metadata = {
  title: "Next.js 16 benchmark app",
  description: "Small benchmark app for markdown and local JSON SSR measurements.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <main className="shell">
          <header className="header">
            <div>
              <p className="eyebrow">Benchmark app</p>
              <h1 className="title">Next.js 16</h1>
            </div>

            <nav className="nav" aria-label="Benchmark routes">
              <a href="/">Home</a>
              <a href="/content">Content</a>
              <a href="/data">Data</a>
            </nav>
          </header>

          <section className="surface">{children}</section>
        </main>
      </body>
    </html>
  );
}
