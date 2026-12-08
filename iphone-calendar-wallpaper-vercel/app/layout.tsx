import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "iPhone Calendar Wallpaper",
  description: "Annual calendar wallpaper that switches with local sunrise and sunset."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body style={{ margin: 0 }}>{children}</body></html>;
}
