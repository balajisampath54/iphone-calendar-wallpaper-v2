export default function Home() {
  return (
    <main style={{ fontFamily: "Arial, sans-serif", padding: 32, lineHeight: 1.5 }}>
      <h1>iPhone Calendar Wallpaper</h1>
      <p>Your wallpaper image endpoint is <code>/api/calendar?lat=...&amp;lon=...</code>.</p>
      <p>Pass the iPhone's current latitude and longitude from Apple Shortcuts. The image switches between light and dark according to local sunrise and sunset.</p>
    </main>
  );
}
