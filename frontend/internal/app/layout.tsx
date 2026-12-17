import Script from "next/script";
import "./style.css";
import "../../shared/client.css";
export const metadata = {
  title: "Kryadha · R&D Labs",
  description: "Internal research and development workspace",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Script src="/connection.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}
