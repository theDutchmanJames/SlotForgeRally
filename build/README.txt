SlotForge Rally application icon

Design (R8-2 "Through the sign"): the flat red rounded tile of the SlotForge apps (#e5484d) with
a white outlined warning diamond and the track of a rally tyre, chunky chevron knobs, running
through it from the bottom left to the top right. The border breaks where the track crosses.

icon.svg is the editable vector master (256 x 256 viewBox).
icon-small.svg is the simplified drawing for 16 and 24 pixels (a heavier border, three knobs).
icon.png is the transparent 1024 x 1024 export of icon.svg.
icon.ico contains PNG images at 16, 24 (both from icon-small.svg), 32, 48, 64, 128 and 256 pixels.

Windows packaging uses icon.ico for the installer, portable app and shortcuts.
icons/ has a PNG per size, 16 to 512 pixels: Linux packaging uses it for the AppImage,
.deb and menu entry (its icon theme has no 1024 pixel size).
macOS packaging converts icon.png for the application and disk image.

When changing the design, edit icon.svg (and icon-small.svg) and run: npx electron tools/build-icon.cts
It writes icon.png, icon.ico and icons/ with transparent corners. Copy icon.png to
renderer/assets/brand/rally-icon.png (the logo inside the app) and run
npx electron tools/build-startup-splash.cts for the installer's startup picture.
Inspect the small sizes before committing.
