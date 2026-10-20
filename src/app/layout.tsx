// The web client is a static, framework-free app in /public (served at "/").
// Next.js provides the API routes (/api/summary, /api/ingest) and this minimal root layout.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
