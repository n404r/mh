import "@fontsource-variable/space-grotesk/index.css";
import "@fontsource-variable/public-sans/index.css";
import "./style.css";
export const metadata = { title: "Managed Hosting", referrer: "no-referrer" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
