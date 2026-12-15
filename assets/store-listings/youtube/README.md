# YouTube channel (@ntfydesk)

ntfy Desk's YouTube channel: https://www.youtube.com/@ntfydesk (channel ID `UCSvunHJsZoqMSH_oCBPpErg`), a Brand Account channel created on 2026-12-15 and managed by the owner's Google account, so it can be handed to another account later. It holds the demo video. Agents reach it through the owner's enactor gateway (apps `youtube_ntfydesk`, `youtube_analytics_ntfydesk`, `youtube_upload_ntfydesk`); nothing in this repository talks to YouTube.

## Channel

| Field | Value |
|---|---|
| Name, handle | ntfy Desk, @ntfydesk |
| Picture | `channel-picture.png` (800 × 800), from `channel-picture.svg` |
| Banner | `channel-banner.png` (2560 × 1440), from `channel-banner.svg` |
| Links | Website `https://ntfy-desk.minddevops.eu`; Chrome Web Store `https://chromewebstore.google.com/detail/ntfy-desk/hiackjkcdodfgcfnpgdehfekanlfbibh`; Source code on GitHub `https://github.com/valentindimitrov/ntfy-desk` |

Description:

> ntfy Desk is a free, open-source browser extension for ntfy.sh and self-hosted ntfy servers. Messages from your topics arrive as desktop notifications and wait in an inbox per topic, with search, Markdown and image previews. Send a note, a file or the page you're on in a few keystrokes, from the popup, the right-click menu or a keyboard shortcut.
>
> No account, no analytics: credentials stay on your device.
>
> Videos here show ntfy Desk in use. Unofficial: not affiliated with ntfy.

## Videos

| Video | Made from | Published |
|---|---|---|
| [ntfy Desk: ntfy notifications in your browser](https://youtu.be/S78V5AwTnhk) | `.output/video/ntfy-desk-demo.mp4` (`pnpm website:video`, 45 s, 1920 × 1080) | public since 2026-12-15; Science & Technology, English, not made for kids |

Its description is the channel description's first two paragraphs followed by the website, Chrome Web Store and GitHub addresses, and "Unofficial: not affiliated with ntfy." Tags: ntfy, ntfy Desk, browser extension, Chrome extension, push notifications, self-hosted, open source, desktop notifications.

Links in video descriptions aren't clickable until the channel has YouTube's advanced features (Studio → Settings → Channel → Feature eligibility: phone verification, then ID or video verification or channel history). Custom video thumbnails need phone verification.

## Remaking the images

Edit the SVGs, never the PNGs, then render them with librsvg (`brew install librsvg`):

```sh
cd assets/store-listings/youtube
rsvg-convert -w 800 -h 800 channel-picture.svg -o channel-picture.png
rsvg-convert -w 2560 -h 1440 channel-banner.svg -o channel-banner.png
```

ImageMagick's own SVG renderer draws the gradients in bands; use `rsvg-convert`. The banner's text uses Helvetica Neue (macOS). YouTube crops the picture to a circle and shows only the banner's middle 1546 × 423 px on every device, which both drawings respect. Upload them in YouTube Studio → Customisation → Profile (the Data API can't set a channel picture). Changing the extension's icon (`assets/icon/icon.svg`) means changing both SVGs here too.
