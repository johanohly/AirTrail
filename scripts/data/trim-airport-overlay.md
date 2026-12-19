# Trim the airport map archive

The airport overlay contains geometry and attributes that the current AirTrail style does not use. `trim-airport-overlay.py` removes them from the existing PMTiles archive without regenerating or simplifying geometry.

```sh
python3 scripts/data/trim-airport-overlay.py \
  airport-overlay-original.pmtiles airport-overlay-trimmed.pmtiles \
  --report airport-overlay-trimmed.json
python3 -m unittest discover -s scripts/data -p 'test_trim_*.py'
```

The script uses Python's standard library. It requires PMTiles v3 with gzip-compressed directories and MVT tiles, and refuses formats or input structures it cannot safely process. Input and output must be different files; existing output is protected unless `--force` is explicit. Output publication is atomic, and an error leaves the previous output intact. File permissions are set to `0644` and mtime to the Unix epoch so the artifact's metadata does not invalidate an isolated Docker layer.

For every retained feature, it checks that IDs, geometry, feature type, other feature fields, layer metadata and all retained properties match the input. It also checks canonical protobuf assumptions, including unique layer names and property keys. Gzip timestamps and metadata ordering are deterministic; byte-for-byte reproducibility assumes the same Python/zlib versions. Keep the dataset's OSM attribution and license notices.

The removal contract is intentionally narrow:

- Remove the `aerodrome` polygon layer; the style uses provider aerodromes and the overlay's `airport_nodes` layer instead.
- Remove runway/taxiway features from `airport_labels`; their labels are rendered from `airport`. Keep gate and terminal labels.
- Remove `osm_id`, `surface`, and `length_m` only in `airport`, `airport_labels`, and `airport_nodes`. Compact unreferenced MVT dictionaries as well.

Review this contract against `src/lib/map/airport-style.ts` whenever the style changes. This contract covers AirTrail’s managed styles. Custom styles that directly reference the removed layers or properties need the original archive. Unknown layers and their properties are preserved. The script discards stale `tilestats` and generator arguments rather than retaining incorrect counts. It keeps spatial bounds, coordinate geometry and the normal maximum zoom unchanged.

For a **lossy size experiment**, `--max-zoom 13` or `--max-zoom 12` discards higher-zoom tiles and updates the header's maximum/center zooms. MapLibre can overzoom retained geometry, but feature classes generated only at removed zooms disappear. This is not equivalent to the default cleanup and is not recommended as a silent replacement for the detailed dataset.

The complete default transform should be checked with the official PMTiles reader and an independent vector tile decoder before publishing a new dataset. Browser checks should include dense hubs, small airfields, runway/taxiway/gate labels, light/dark themes and zoom transitions. A decoder comparison proves retained geometry and attributes, not all rendering behavior.

For adapter-node 6 builds, the exact final archive must exist in `static/` while the application is built, so its static asset table records the correct size and ETag. It may then be omitted from the application build layer and restored unchanged in a separate stable Docker layer. Copying a new file into a finished build does not register it as a static asset.
