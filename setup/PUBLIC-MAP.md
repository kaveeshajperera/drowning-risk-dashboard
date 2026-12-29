# Public map maintenance

GitHub Pages serves the static files in the repository root. The dashboard reads the configured Google Sheets CSV on load and every five minutes. The emergency panel works independently of the data feed. Reports open the existing Google Form with a draft. Only the visitor can submit it.

## Map display rules

- A report may have high, lower or unclassified risk independently of its pin accuracy. Initial map view uses the high-risk layer. Typing a new name broadens the search to all risk categories. Filters can narrow the results again.
- Under-review rows remain searchable and count towards the district and national summaries. Nearby and map-area searches exclude them. All these decisions are local display rules. The source sheet is unchanged.
- The map checks a local simplified district polygon for every point. An outside point, a district conflict, a missing or invalid coordinate, a review hold or a sensitive address prevents the point from displaying. Some shoreline and border sites need human confirmation because the outlines are simplified. Never move a pin merely to fit the polygon.
- A previous set of 21 audit conflicts is matched against the ID and the old coordinate fingerprint. Moving a pin triggers a new geographic check. Public aliases in data/search.json are keyed by ID and the source-name fingerprint so that reused IDs cannot silently inherit another place name. A renamed entry may need new aliases.
- Coordinates repeated to five decimal places are flagged. Two to four colocated reports can share an approximate marker. Five or more at the same position are withheld unless individually documented. The threshold is a display choice to guard against town-centre defaults. Any shared coordinate is ineligible for the verified symbol or QR export.
- A unique point needs explicit verification and a valid date to show a solid pin. All other displayed locations use a shaded symbol of fixed screen size. The symbol represents approximate location only. It implies no measured radius. Distances use the map reference and are straight-line estimates.
- To document a checked point, use the existing Geocoding Status column or add Verification Status and set it to VERIFIED. Include Verified On as an ISO date such as 2026-01-31. The optional Verification Status takes precedence. Verification should follow independent confirmation at the actual water body. An automated geocoder result alone is insufficient.
- A QR code is generated locally as an SVG for an eligible report with a unique link. Test the link before printing. Keep record IDs unique and stable. For older duplicate IDs, a source-name suffix disambiguates links. If a suffix or ID changes, recheck printed links.
- Dataset Updated accepts an ISO date. With no supplied source date the interface says it is unavailable. The retrieval time is never shown as an update date.

## Search, privacy and coverage

Optional public columns are Name EN, Name SI, Name TA, Search Aliases, Public Hazards, and Waterbody Type. Prefer short public place names. Keep private details and exact addresses out of every column in the published CSV. Client-side filtering cannot restrict access to a published sheet. Free-text notes and private QA columns are excluded from the cards. Do not check the original workbooks, GPS data, or Google Form responses into this repository.

English search names are proposed geographic aliases. Source place names remain in their submitted language. District and locality terms support all three languages where a translation is available. Alternate spellings and local water-feature terms are also indexed. Water types derived from text are labelled as inferred. Types may overlap. The national panel counts reports, including those without eligible locations. Coverage represents submissions only.

The location button asks for permission only when used. The browser computes distances locally. Map tiles come from external providers. Loading landmarks sends the current view bounds to OpenStreetMap Overpass. No continuous place queries run. Official hazard and weather links open the responsible agency’s bulletins. The map does not issue live alerts.

## Checks

Run `node tests/risk.cjs` from the repository root. Serve the root with a static web server to check the interface. Confirm the search, language selectors, emergency panel, correction form, location permissions and district export after a feed change. Avoid submitting test responses to the production form.

See data/ATTRIBUTION.txt, data/PLACE_NAMES_LICENSE.txt and vendor/qrcode-LICENSE.txt for source acknowledgements. Medical and emergency references are linked directly in the emergency panel. Clinical and language reviewers should check the public wording before a formal Ministry release.
