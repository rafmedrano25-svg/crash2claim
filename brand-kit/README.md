# Crash2Claim Master Brand Kit

Taken from the live website (crash2claim.com) and its repository, December 2026.
Start with `Crash2Claim-Brand-Guidelines.pdf`.

| Folder | Contents |
| --- | --- |
| `01-logos/svg` | Vector logo: primary (light backgrounds) and white (dark backgrounds) |
| `01-logos/png` | Transparent PNGs at 1000, 2000 and 4000 px wide, plus one of each on its background |
| `01-logos/social` | Square profile image (original from the YouTube channel) and the site's social share image |
| `02-colors` | Swatch sheet, CSS variables and JSON with HEX and RGB |
| `03-typography` | Type reference, the site's Inter web font and its license |

## Notes

- **Logo source.** The website draws the logo as live text, so no logo file existed. The SVGs are that
  text converted to outlines from the site's own font file (Inter 600, -0.02em) and compared with the
  live header.
- **No favicon or icon.** The website and repository do not have one, so none is included.
- **Fonts.** `inter-latin-var.woff2` is the site's web font (Latin characters only). For desktop apps,
  install Inter from https://rsms.me/inter.
- **Superseded values.** `#0EA5A4` (teal) and `#E04321` (dark coral) remain in older stylesheets but are
  overridden on the live pages. Use `#0B8F8E` and `#E8482A`.
