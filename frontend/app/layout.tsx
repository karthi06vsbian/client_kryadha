import "./style.css";
export const metadata = {
  title: "Kryadha · R&D Labs",
  description: "Internal research and development workspace",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
