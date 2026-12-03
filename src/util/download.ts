import { join } from 'node:path';
import { Koordinates } from 'koordinates-api';

export const linzApi = new Koordinates({
  host: 'https://data.linz.govt.nz',
  // eslint-disable-next-line dot-notation
  apiKey: process.env['LINZ_API_KEY']!,
});

export const LINZ_LAYER = 105588;
export const LINZ_LAYER_NAME_SUBSTR = 'nz-facilities';

export const SOURCE_DIR = join(import.meta.dirname, '../../tmp');
export const SOURCE_FILE = join(SOURCE_DIR, 'source.csv');
export const PROCESSED_FILE = join(SOURCE_DIR, 'source.geo.jsonl');

export async function downloadExport() {
  await linzApi.downloadAndExtractCSV({
    layerNameSubstr: LINZ_LAYER_NAME_SUBSTR,
    outputFile: SOURCE_FILE,
  });
}
