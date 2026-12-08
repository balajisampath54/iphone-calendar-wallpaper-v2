# iPhone Calendar Wallpaper

This Next.js project creates a 900 × 1950 annual calendar wallpaper.

## Automatic sunrise/sunset theme

The image endpoint requires the iPhone's current coordinates:

`/api/calendar?lat=13.0827&lon=80.2707`

- Between local sunrise and sunset: light wallpaper.
- Between local sunset and sunrise: dark wallpaper.
- Uses the current date in India Standard Time.
- The current month title and today's date are highlighted in red.

## Deploy

Import this repository into Vercel and deploy with the default Next.js settings.

## Apple Shortcuts

In the Shortcut, get the device's current location, extract its latitude and longitude, build the endpoint URL with those values, get contents of that URL, then set the Lock Screen wallpaper to the returned image.

For the wallpaper to change at sunrise and sunset, create separate personal automations triggered at Sunrise and Sunset, each running the same shortcut. Keep the midnight automation too, so the date refreshes daily.
