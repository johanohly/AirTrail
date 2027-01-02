// Refuses a cut-off or wrong airport overlay. `--world` also refuses one that
// covers only part of the world, which is what publishing needs.
import { openAsBlob } from 'node:fs';
import { FileSource, PMTiles } from 'pmtiles';

const [path, world] = process.argv.slice(2);
const file = await openAsBlob(path);
const overlay = new PMTiles(new FileSource(file));
const need = (ok, problem) => {
  if (ok) return;
  console.error(`${path}: ${problem}`);
  process.exit(1);
};

const header = await overlay.getHeader();
const { vector_layers: layers = [] } = await overlay.getMetadata();
const end = header.tileDataOffset + header.tileDataLength;
need(end === file.size, 'the file is cut off');
need(header.minZoom === 9 && header.maxZoom === 14, 'wrong zoom range');
need(
  layers.some(({ id }) => id === 'airport'),
  'no airport layer',
);

// Zoom 14 tiles at Los Angeles, Copenhagen, Hong Kong, Sao Paulo and Sydney.
const airports = {
  LAX: [2803, 6548],
  CPH: [8767, 5132],
  HKG: [13376, 7150],
  GRU: [6076, 9289],
  SYD: [15072, 9836],
};
if (world === '--world')
  for (const [name, [x, y]] of Object.entries(airports))
    need(await overlay.getZxy(14, x, y), `nothing at ${name}`);
console.log(`${path}: ok, ${header.numAddressedTiles} tiles`);
