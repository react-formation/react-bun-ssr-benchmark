import { Link, Outlet } from "react-bun-ssr/route";
import styles from "./root.module.css";

export default function RootLayout() {
  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Benchmark app</p>
          <h1 className={styles.title}>rbssr</h1>
        </div>

        <nav className={styles.nav} aria-label="Benchmark routes">
          <Link to="/">Home</Link>
          <Link to="/content">Content</Link>
          <Link to="/data">Data</Link>
        </nav>
      </header>

      <section className={styles.surface}>
        <Outlet />
      </section>
    </main>
  );
}

export function head() {
  return (
    <>
      <title>rbssr benchmark app</title>
      <meta
        name="description"
        content="Small benchmark app for markdown and local JSON SSR measurements."
      />
    </>
  );
}
