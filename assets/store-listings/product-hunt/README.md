# Product Hunt launch

Text and images for the ntfy Desk launch on Product Hunt (`https://www.producthunt.com/launch`), kept here so the launch form is copy and paste, like the store listings. Drafted on 2026-12-14. The launch draft exists on Product Hunt (launch 1361943, `https://www.producthunt.com/posts/ntfy-desk/edit`), created with these fields through enactor's `product_hunt` app; it has no launch date and isn't submitted. Its gallery uses the website's light and dark overview screenshots and its social card (`/social-card.png`) rather than the PNGs here; Product Hunt also added the GitHub tag from the source link.

Before launching, check that both store items are public: on 2026-12-14 the Chrome Web Store item was live, while the Firefox add-on page still wasn't public (AMO's API asked for a login for it). The links below assume both are public. If the Firefox add-on isn't public yet, leave it out of **Additional links** and drop the word "Firefox" from the description and the first comment.

The field limits are the composer's, read through enactor's `product_hunt` app on 2026-12-14: name 40 characters, tagline 60, description 6 to 500, at most 3 topics and 3 categories, launch dates up to a month ahead at 00:01 Pacific. The account was eligible to launch then.

## Fields

**Product link** (the main URL)

```text
https://ntfy-desk.minddevops.eu
```

**Name** (9 / 40)

```text
ntfy Desk
```

**Tagline** (51 / 60)

```text
Send and receive ntfy notifications in your browser
```

**Description** (448 / 500)

```text
A browser extension for ntfy.sh and self-hosted ntfy servers. Messages from your topics arrive as desktop notifications and wait in an inbox per topic, with search, Markdown and image previews. Send a note, a file or the page you're on in a few keystrokes, from the popup, the right-click menu or a shortcut. Works with a fallback address for your server. No account, no analytics: credentials stay on your device. Free, open source and unofficial.
```

**Additional links**

```text
https://chromewebstore.google.com/detail/ntfy-desk/hiackjkcdodfgcfnpgdehfekanlfbibh
https://addons.mozilla.org/firefox/addon/ntfy-desk/
https://github.com/valentindimitrov/ntfy-desk
```

**Topics** (3 at most): Chrome Extensions, Productivity, Developer Tools. Open source is its own switch below, so it needs no topic.

**Categories** (3 at most): Chrome Extensions (`chrome-extensions`), Automation tools (`automation`), Messaging apps (`messaging-apps`).

**Pricing**: Free. The optional tips unlock nothing, so they don't make it "Free options".

**Open source**: yes. **Solo maker**: yes. **Promo code**: none.

**X/Twitter handle**: none for the product.

## Images

| File | Field | Size |
|---|---|---|
| `thumbnail.png` | Thumbnail | 240 × 240 px, from `assets/icon/icon.svg` |
| `gallery-1-light.png` | Gallery, first image | 1270 × 760 px, from `../screenshots/overview-light.png` |
| `gallery-2-dark.png` | Gallery | 1270 × 760 px, from `../screenshots/overview-dark.png` |

The gallery images are the store screenshots scaled to 760 px high and centred on a 1270 × 760 canvas filled with the screenshot's corner colour, so nothing is cropped. Remake them after `pnpm website:screenshots`:

```bash
cd assets/store-listings
magick -background none -density 384 ../icon/icon.svg -resize 240x240 product-hunt/thumbnail.png
for t in light dark; do
  n=$([ $t = light ] && echo 1 || echo 2)
  bg=$(magick screenshots/overview-$t.png -format '%[pixel:p{0,0}]' info:)
  magick screenshots/overview-$t.png -resize x760 -background "$bg" -gravity center -extent 1270x760 product-hunt/gallery-$n-$t.png
done
```

A 20 to 40 second video (a notification arriving, then **Send this page to ntfy**) would make a better first gallery item, but it isn't recorded yet. Product Hunt takes it as a YouTube link.

## Maker's first comment

`first-comment.md`. Post it as soon as the launch goes live. Its first paragraph is the place for your own reason for building ntfy Desk, in your own words.

## Launch day

- Schedule for 12:01 AM Pacific. Tuesday to Thursday brings the most traffic; a weekend has less competition, which may suit a niche tool better.
- Answer every comment that day.
- Share the launch where ntfy users are (the ntfy Discord or Matrix room, r/selfhosted, r/homelab), without asking for upvotes: Product Hunt penalises vote requests.
