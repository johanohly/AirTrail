"""Run with python3 -m unittest discover -s scripts/data -p 'test_trim_*.py'."""

import gzip
import importlib.util
import json
from pathlib import Path
import struct
import stat
import tempfile
import unittest

MODULE_PATH = Path(__file__).with_name("trim-airport-overlay.py")
spec = importlib.util.spec_from_file_location("trim_airport_overlay", MODULE_PATH)
trim = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trim)


def number_field(number, value):
    return trim.encode_varint(number << 3) + trim.encode_varint(value)


def feature(pairs, identity=77):
    tags = b"".join(trim.encode_varint(key) + trim.encode_varint(value) for key, value in pairs)
    return (number_field(1, identity) + trim.bytes_field(2, tags) + number_field(3, 1)
            + trim.bytes_field(4, bytes((9, 20, 40))) + number_field(17, 123))


def layer(name, keys, values, features):
    body = trim.bytes_field(1, name.encode()) + number_field(15, 2) + number_field(5, 4096)
    body += b"".join(trim.bytes_field(2, item) for item in features)
    body += b"".join(trim.bytes_field(3, key.encode()) for key in keys)
    body += b"".join(trim.bytes_field(4, trim.bytes_field(1, value.encode())) for value in values)
    return trim.bytes_field(3, body)


def sample_tile():
    return (
        layer("aerodrome", ["name"], ["Unrendered boundary"], [feature([(0, 0)])])
        + layer("airport", ["osm_id", "surface", "length_m", "width_m", "ref"],
                ["way/1", "asphalt", "1000", "45", "04/22"],
                [feature([(0, 0), (1, 1), (2, 2), (3, 3), (4, 4)])])
        + layer("airport_labels", ["type", "name", "osm_id"],
                ["runway", "taxiway", "terminal", "gate", "Terminal 3", "A17", "way/2"],
                [feature([(0, 0)], 1), feature([(0, 1)], 2),
                 feature([(0, 2), (1, 4), (2, 6)], 3), feature([(0, 3), (1, 5)], 4)])
        + layer("airport_nodes", ["name", "osm_id"], ["Example Airport", "way/3"],
                [feature([(0, 0), (1, 1)])])
        + layer("future_layer", ["osm_id", "surface"], ["keep-id", "keep-surface"],
                [feature([(0, 0), (1, 1)])])
    )


def archive_file(path):
    # z0 tile 0 and z1 tile 0; include a shared payload to exercise offsets/runs.
    raw = sample_tile()
    packed = trim.compress(raw)
    rows = [[0, 1, len(packed), 0], [1, 1, len(packed), 0]]
    root = trim.encode_directory(rows)
    metadata = trim.compress(json.dumps({
        "name": "fixture", "tilestats": {"stale": True},
        "vector_layers": [
            {"id": "airport", "minzoom": 0, "maxzoom": 1,
             "fields": {"osm_id": "String", "width_m": "String"}},
            {"id": "aerodrome", "fields": {"name": "String"}},
        ],
    }).encode())
    header = bytearray(127)
    header[:8] = b"PMTiles\x03"
    json_offset = 127 + len(root)
    tile_offset = json_offset + len(metadata)
    header[8:96] = struct.pack("<11Q", 127, len(root), json_offset, len(metadata),
                              tile_offset, 0, tile_offset, len(packed), 2, 2, 1)
    header[96:102] = bytes((1, 2, 2, 1, 0, 1))
    header[118] = 1
    path.write_bytes(bytes(header) + root + metadata + packed)


class TileTests(unittest.TestCase):
    def test_retains_geometry_and_only_removes_unused_data(self):
        before = trim.tile_semantics(sample_tile())
        after = trim.tile_semantics(trim.trim_tile(sample_tile()))
        self.assertNotIn("aerodrome", after)
        self.assertEqual(len(after["airport_labels"][1]), 2)
        airport = after["airport"][1][0]
        self.assertEqual(airport[0], before["airport"][1][0][0])
        self.assertEqual(set(airport[1]), {b"width_m", b"ref"})
        self.assertEqual(airport[1][b"width_m"], trim.bytes_field(1, b"45"))
        self.assertEqual(after["airport_labels"][1][0][0], before["airport_labels"][1][2][0])
        self.assertEqual(after["future_layer"], before["future_layer"])
        self.assertEqual(set(after["airport_nodes"][1][0][1]), {b"name"})

    def test_removal_compacts_unused_key_and_value_dictionaries(self):
        result = trim.trim_tile(sample_tile())
        self.assertNotIn(b"way/1", result)
        self.assertNotIn(b"asphalt", result)
        self.assertNotIn(b"Unrendered boundary", result)
        self.assertIn(b"keep-id", result)
        self.assertEqual(result, trim.trim_tile(result))

    def test_refuses_split_tags_instead_of_silently_discarding_them(self):
        invalid = layer("airport", ["ref"], ["04/22"],
                        [feature([(0, 0)]) + trim.bytes_field(2, bytes((0, 0)))])
        with self.assertRaisesRegex(ValueError, "Split/repeated"):
            trim.trim_tile(invalid)

    def test_refuses_duplicate_keys_and_invalid_tag_indices(self):
        with self.assertRaisesRegex(ValueError, "Duplicate keys"):
            trim.trim_tile(layer("airport", ["ref", "ref"], ["04"], [feature([(0, 0)])]))
        with self.assertRaisesRegex(ValueError, "Invalid tag index"):
            trim.trim_tile(layer("airport", ["ref"], ["04"], [feature([(1, 0)])]))

    def test_refuses_truncated_protobuf_and_varints(self):
        for invalid in (b"\x1a\xff", b"\x1a\x10\x01", b"\x80" * 12):
            with self.assertRaises(ValueError):
                trim.trim_tile(invalid)


class ArchiveTests(unittest.TestCase):
    def test_output_is_deterministic_readable_and_does_not_replace_input(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source, first, second = root / "input", root / "first", root / "second"
            archive_file(source)
            original = source.read_bytes()
            report = trim.transform(source, first)
            trim.transform(source, second)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            self.assertEqual(source.read_bytes(), original)
            self.assertEqual(first.stat().st_mtime_ns, 0)
            self.assertEqual(stat.S_IMODE(first.stat().st_mode), 0o644)
            self.assertEqual(report["validated_unique_tiles"], 1)
            self.assertFalse(report["lossy_zoom_reduction"])
            output = trim.Archive(first)
            try:
                self.assertEqual(output.header[101], 1)
                self.assertEqual(output.addressed_tiles, 2)
                self.assertNotIn("tilestats", output.metadata)
                self.assertEqual([layer["id"] for layer in output.metadata["vector_layers"]], ["airport"])
                self.assertNotIn("osm_id", output.metadata["vector_layers"][0]["fields"])
                _, _, length, offset = output.entries[0]
                self.assertEqual(gzip.decompress(output.read(output.tile_offset + offset, length)),
                                 trim.trim_tile(sample_tile()))
            finally:
                output.close()
            with self.assertRaisesRegex(ValueError, "Output exists"):
                trim.transform(source, first)
            with self.assertRaisesRegex(ValueError, "must differ"):
                trim.transform(source, source, force=True)

    def test_lossy_max_zoom_updates_header_and_omits_higher_tiles(self):
        with tempfile.TemporaryDirectory() as temp:
            source, output = Path(temp) / "input", Path(temp) / "output"
            archive_file(source)
            report = trim.transform(source, output, max_zoom=0)
            self.assertTrue(report["lossy_zoom_reduction"])
            result = trim.Archive(output)
            try:
                self.assertEqual(result.header[101], 0)
                self.assertEqual(result.header[118], 0)
                self.assertEqual(result.metadata["vector_layers"][0]["maxzoom"], 0)
                self.assertEqual(result.addressed_tiles, 1)
                self.assertEqual(result.entries[0][:2], [0, 1])
            finally:
                result.close()

    def test_unsupported_format_leaves_no_output(self):
        with tempfile.TemporaryDirectory() as temp:
            source, output = Path(temp) / "input", Path(temp) / "output"
            source.write_bytes(b"not a PMTiles file")
            with self.assertRaises(ValueError):
                trim.transform(source, output)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
