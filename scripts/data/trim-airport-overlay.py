#!/usr/bin/env python3
"""Remove unused AirTrail vector data without re-running geometry simplification.

Only Python's standard library is needed. The input must be PMTiles v3 with
MVT tiles and gzip internal/tile compression. Retained feature geometry, IDs,
types, extents and properties are checked before writing. Output is deterministic
for the same input/options and Python/zlib versions; it is written atomically.

The removal contract matches src/lib/map/airport-style.ts: aerodrome polygons,
runway/taxiway copies in airport_labels, and osm_id/surface/length_m are unused.
Revisit this contract whenever the map style starts consuming new properties.

--max-zoom is deliberately lossy and intended for size/quality experiments.
"""

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import tempfile

REMOVED_PROPERTIES = frozenset(("osm_id", "surface", "length_m"))
OVERLAY_LAYERS = frozenset(("airport", "airport_labels", "airport_nodes"))
HEADER_SIZE = 127
MAX_ROOT_BYTES = 16384 - HEADER_SIZE


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_varint(data, position):
    value = 0
    for shift in range(0, 70, 7):
        require(position < len(data), "Truncated varint")
        byte = data[position]
        position += 1
        require(shift < 63 or byte <= 1, "Varint exceeds uint64")
        value |= (byte & 127) << shift
        if byte < 128:
            return value, position
    raise ValueError("Invalid varint")


def encode_varint(value):
    require(0 <= value < 2**64, "Invalid uint64")
    result = bytearray()
    while value > 127:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)


def packed_varints(data):
    result, position = [], 0
    while position < len(data):
        value, position = read_varint(data, position)
        result.append(value)
    return result


def fields(data):
    """Return field number, wire type, value and untouched encoded field."""
    result, position = [], 0
    while position < len(data):
        start = position
        tag, position = read_varint(data, position)
        number, wire = tag >> 3, tag & 7
        require(number > 0, "Invalid protobuf field number")
        if wire == 0:
            value, position = read_varint(data, position)
        elif wire in (1, 2, 5):
            if wire == 2:
                length, position = read_varint(data, position)
            else:
                length = 8 if wire == 1 else 4
            require(length <= len(data) - position, "Truncated protobuf field")
            value = data[position : position + length]
            position += length
        else:
            raise ValueError(f"Unsupported protobuf wire type {wire}")
        result.append((number, wire, value, data[start:position]))
    return result


def bytes_field(number, value):
    return encode_varint(number << 3 | 2) + encode_varint(len(value)) + value


def compress(data):
    # Fix both timestamp and OS header byte for reproducible gzip headers.
    result = bytearray(gzip.compress(data, compresslevel=6, mtime=0))
    result[9] = 255
    return bytes(result)


def parse_layer(data):
    layer_fields = fields(data)
    names = [value for number, wire, value, _ in layer_fields if number == 1 and wire == 2]
    require(len(names) == 1, "A layer must have exactly one name")
    name = names[0].decode("utf-8")
    keys = [value for number, wire, value, _ in layer_fields if number == 3 and wire == 2]
    values = [value for number, wire, value, _ in layer_fields if number == 4 and wire == 2]
    require(len(keys) == len(set(keys)), f"Duplicate keys in layer {name}")
    features = []
    for number, wire, value, _ in layer_fields:
        if number != 2:
            continue
        require(wire == 2, "Feature must be length-delimited")
        feature_fields = fields(value)
        tag_fields = [item for item in feature_fields if item[0] == 2]
        require(len(tag_fields) <= 1, "Split/repeated feature tags are unsupported")
        require(not tag_fields or tag_fields[0][1] == 2, "Tags must be packed varints")
        tags = packed_varints(tag_fields[0][2]) if tag_fields else []
        require(len(tags) % 2 == 0, "Unpaired feature tag")
        pairs = list(zip(tags[::2], tags[1::2]))
        require(len(pairs) == len(set(tags[::2])), "Duplicate feature property")
        require(all(key < len(keys) and value < len(values) for key, value in pairs), "Invalid tag index")
        features.append((feature_fields, pairs))
    return name, layer_fields, keys, values, features


def retained_pairs(name, keys, values, pairs):
    if name == "airport_labels":
        for key, value in pairs:
            if keys[key] == b"type":
                label_types = [v for n, wire, v, _ in fields(values[value]) if n == 1 and wire == 2]
                require(len(label_types) == 1, "Invalid airport label type")
                if label_types[0] in (b"runway", b"taxiway"):
                    return None
    if name in OVERLAY_LAYERS:
        return [(key, value) for key, value in pairs if keys[key].decode("utf-8") not in REMOVED_PROPERTIES]
    return pairs


def feature_semantics(feature_fields, pairs, keys, values):
    return (
        tuple(raw for number, _, _, raw in feature_fields if number != 2),
        {keys[key]: values[value] for key, value in pairs},
    )


def tile_semantics(data):
    result = {}
    for number, wire, value, _ in fields(data):
        if number != 3:
            continue
        require(wire == 2, "Layer must be length-delimited")
        name, layer_fields, keys, values, features = parse_layer(value)
        require(name not in result, "Duplicate layer name")
        result[name] = (
            tuple(raw for n, _, _, raw in layer_fields if n not in (2, 3, 4)),
            [feature_semantics(ff, pairs, keys, values) for ff, pairs in features],
        )
    return result


def trim_tile(data):
    output, expected, seen = [], {}, set()
    for number, wire, value, raw in fields(data):
        if number != 3:
            output.append(raw)
            continue
        require(wire == 2, "Layer must be length-delimited")
        name, layer_fields, keys, values, features = parse_layer(value)
        require(name not in seen, "Duplicate layer name")
        seen.add(name)
        if name == "aerodrome":
            continue
        retained = []
        for feature_fields, pairs in features:
            new_pairs = retained_pairs(name, keys, values, pairs)
            if new_pairs is not None:
                retained.append((feature_fields, new_pairs))
        if not retained:
            continue
        expected[name] = (
            tuple(raw for n, _, _, raw in layer_fields if n not in (2, 3, 4)),
            [feature_semantics(ff, pairs, keys, values) for ff, pairs in retained],
        )
        used_keys = sorted({key for _, pairs in retained for key, _ in pairs})
        used_values = sorted({value for _, pairs in retained for _, value in pairs})
        key_indices = {key: i for i, key in enumerate(used_keys)}
        value_indices = {value: i for i, value in enumerate(used_values)}
        layer_output = [raw for n, _, _, raw in layer_fields if n not in (2, 3, 4)]
        for feature_fields, pairs in retained:
            tags = b"".join(encode_varint(key_indices[k]) + encode_varint(value_indices[v]) for k, v in pairs)
            feature = b"".join(bytes_field(2, tags) if n == 2 else raw for n, _, _, raw in feature_fields)
            layer_output.append(bytes_field(2, feature))
        layer_output.extend(bytes_field(3, keys[key]) for key in used_keys)
        layer_output.extend(bytes_field(4, values[value]) for value in used_values)
        output.append(bytes_field(3, b"".join(layer_output)))
    result = b"".join(output)
    require(tile_semantics(result) == expected, "Retained feature validation failed")
    return result


def decode_directory(data):
    data = gzip.decompress(data)
    count, position = read_varint(data, 0)
    require(count <= len(data) // 4, "Invalid directory entry count")
    rows, tile_id = [], 0
    for i in range(count):
        delta, position = read_varint(data, position)
        require(i == 0 or delta > 0, "Unordered directory")
        tile_id += delta
        rows.append([tile_id, 0, 0, 0])
    for column in (1, 2):
        for row in rows:
            row[column], position = read_varint(data, position)
    for i, row in enumerate(rows):
        offset, position = read_varint(data, position)
        require(offset > 0 or i > 0, "Invalid first directory offset")
        row[3] = rows[i - 1][3] + rows[i - 1][2] if offset == 0 else offset - 1
        require(row[2] > 0, "Empty directory payload")
    require(position == len(data), "Trailing directory bytes")
    return rows


def encode_directory(rows):
    output, previous = [encode_varint(len(rows))], 0
    for tile_id, _, _, _ in rows:
        output.append(encode_varint(tile_id - previous))
        previous = tile_id
    for column in (1, 2):
        output.extend(encode_varint(row[column]) for row in rows)
    for i, row in enumerate(rows):
        contiguous = i and row[3] == rows[i - 1][3] + rows[i - 1][2]
        output.append(encode_varint(0 if contiguous else row[3] + 1))
    return compress(b"".join(output))


class Archive:
    def __init__(self, path):
        self.file = open(path, "rb")
        try:
            self.load()
        except BaseException:
            self.file.close()
            raise

    def load(self):
        self.size = os.fstat(self.file.fileno()).st_size
        self.header = self.read(0, HEADER_SIZE)
        require(self.header[:8] == b"PMTiles\x03", "Expected PMTiles v3")
        require(self.header[97:100] == bytes((2, 2, 1)), "Expected gzip directories and gzip MVT tiles")
        (self.root_offset, self.root_length, self.json_offset, self.json_length,
         self.leaf_offset, self.leaf_length, self.tile_offset, self.tile_length,
         self.addressed_tiles, self.entry_count, self.content_count) = struct.unpack("<11Q", self.header[8:96])
        self.metadata = json.loads(gzip.decompress(self.read(self.json_offset, self.json_length)))
        self.entries = self.directory(self.root_offset, self.root_length)
        previous_end = -1
        for tile_id, run, length, offset in self.entries:
            require(tile_id > previous_end and run > 0, "Overlapping or unordered tile runs")
            previous_end = tile_id + run - 1
            require(offset + length <= self.tile_length, "Tile outside tile-data section")

    def read(self, offset, length):
        require(0 <= offset <= self.size and 0 <= length <= self.size - offset, "Archive section outside file")
        self.file.seek(offset)
        data = self.file.read(length)
        require(len(data) == length, "Truncated archive")
        return data

    def directory(self, offset, length, depth=0):
        require(depth <= 3, "Directory nesting exceeds reader limit")
        entries = []
        for row in decode_directory(self.read(offset, length)):
            if row[1]:
                entries.append(row)
            else:
                require(row[3] + row[2] <= self.leaf_length, "Directory outside leaf section")
                entries.extend(self.directory(self.leaf_offset + row[3], row[2], depth + 1))
        return entries

    def close(self):
        self.file.close()


def transform(input_path, output_path, max_zoom=None, force=False):
    input_path, output_path = Path(input_path), Path(output_path)
    require(input_path.resolve() != output_path.resolve(), "Input and output must differ")
    require(force or not output_path.exists(), "Output exists; use --force to replace it")
    require(max_zoom is None or 0 <= max_zoom <= 26, "Maximum zoom must be between 0 and 26")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    source = Archive(input_path)
    try:
        require(max_zoom is None or max_zoom >= source.header[100], "Maximum zoom excludes the entire archive")
        last_tile = (4 ** (max_zoom + 1) - 1) // 3 - 1 if max_zoom is not None else 2**64 - 1
        rows, old_offsets, content_hashes = [], {}, {}
        checked = removed = payload_bytes = 0
        with tempfile.TemporaryDirectory(prefix="airtrail-map-", dir=output_path.parent) as temp:
            payload_path = Path(temp) / "tiles"
            with open(payload_path, "wb") as payload:
                for tile_id, run, length, offset in source.entries:
                    if tile_id > last_tile:
                        break
                    run = min(run, last_tile - tile_id + 1)
                    cache_key = (offset, length)
                    if cache_key not in old_offsets:
                        raw = gzip.decompress(source.read(source.tile_offset + offset, length))
                        trimmed = trim_tile(raw)
                        checked += 1
                        if not trimmed:
                            old_offsets[cache_key] = None
                            removed += 1
                        else:
                            packed = compress(trimmed)
                            digest = hashlib.sha256(packed).digest()
                            if digest not in content_hashes:
                                content_hashes[digest] = (payload.tell(), len(packed))
                                payload.write(packed)
                                payload_bytes += len(packed)
                            old_offsets[cache_key] = content_hashes[digest]
                    location = old_offsets[cache_key]
                    if location is not None:
                        new_offset, new_length = location
                        if rows and rows[-1][0] + rows[-1][1] == tile_id and rows[-1][2:] == [new_length, new_offset]:
                            rows[-1][1] += run
                        else:
                            rows.append([tile_id, run, new_length, new_offset])
            require(rows, "No retained tiles")
            leaves, root, leaf_bytes = [], [], 0
            for i in range(0, len(rows), 4096):
                chunk = rows[i : i + 4096]
                directory = encode_directory(chunk)
                root.append([chunk[0][0], 0, len(directory), leaf_bytes])
                leaves.append(directory)
                leaf_bytes += len(directory)
            root_data = encode_directory(root)
            require(len(root_data) <= MAX_ROOT_BYTES, "Root directory exceeds first 16 KiB")
            metadata = source.metadata
            metadata.pop("tilestats", None)
            metadata.pop("generator_options", None)
            metadata["generator"] = "AirTrail trim-airport-overlay.py"
            metadata["vector_layers"] = [layer for layer in metadata.get("vector_layers", []) if layer["id"] != "aerodrome"]
            target_zoom = min(source.header[101], max_zoom) if max_zoom is not None else source.header[101]
            for layer in metadata["vector_layers"]:
                if layer["id"] in OVERLAY_LAYERS:
                    for key in REMOVED_PROPERTIES:
                        layer.get("fields", {}).pop(key, None)
                if "maxzoom" in layer:
                    layer["maxzoom"] = min(layer["maxzoom"], target_zoom)
            if "maxzoom" in metadata:
                metadata["maxzoom"] = str(target_zoom) if isinstance(metadata["maxzoom"], str) else target_zoom
            metadata_data = compress(json.dumps(metadata, sort_keys=True, separators=(",", ":")).encode())
            root_offset = HEADER_SIZE
            json_offset = root_offset + len(root_data)
            leaf_offset = json_offset + len(metadata_data)
            tile_offset = leaf_offset + leaf_bytes
            header = bytearray(source.header)
            header[8:96] = struct.pack("<11Q", root_offset, len(root_data), json_offset,
                                      len(metadata_data), leaf_offset, leaf_bytes, tile_offset,
                                      payload_bytes, sum(row[1] for row in rows), len(rows), len(content_hashes))
            header[96] = 1
            header[101] = target_zoom
            header[118] = min(header[118], target_zoom)
            candidate = Path(temp) / "output.pmtiles"
            with open(candidate, "wb") as output:
                output.write(header)
                output.write(root_data)
                output.write(metadata_data)
                for leaf in leaves:
                    output.write(leaf)
                with open(payload_path, "rb") as payload:
                    shutil.copyfileobj(payload, output, 1024 * 1024)
                output.flush()
                os.fsync(output.fileno())
            # Stable metadata also allows an isolated Docker COPY layer to be reused.
            os.chmod(candidate, 0o644)
            os.utime(candidate, ns=(0, 0))
            size = candidate.stat().st_size
            # Reopen the output to verify serialized header/directory consistency.
            verification = Archive(candidate)
            try:
                require(verification.entries == rows, "Written directory differs")
            finally:
                verification.close()
            if force:
                os.replace(candidate, output_path)
            else:
                # Atomic publication without overwriting an output created meanwhile.
                os.link(candidate, output_path)
        return {
            "input_bytes": source.size,
            "output_bytes": size,
            "saved_bytes": source.size - size,
            "validated_unique_tiles": checked,
            "empty_unique_tiles_removed": removed,
            "output_unique_tiles": len(content_hashes),
            "output_addressed_tiles": sum(row[1] for row in rows),
            "output_tile_bytes": payload_bytes,
            "max_zoom": target_zoom,
            "lossy_zoom_reduction": target_zoom < source.header[101],
        }
    finally:
        source.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--max-zoom", type=int, help="Lossy experiment: discard higher zooms and overzoom retained tiles")
    parser.add_argument("--force", action="store_true", help="Atomically replace an existing output")
    parser.add_argument("--report", type=Path, help="Also write the JSON size/validation report here")
    args = parser.parse_args()
    try:
        report = transform(args.input, args.output, args.max_zoom, args.force)
    except (ValueError, OSError, EOFError) as error:
        parser.exit(1, f"{error}\n")
    encoded = json.dumps(report, indent=2) + "\n"
    if args.report:
        args.report.write_text(encoded)
    print(encoded, end="")


if __name__ == "__main__":
    main()
