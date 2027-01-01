import { processAirTrailFile } from '#lib/import/airtrail.ts';
import { processAITAFile } from '#lib/import/aita.ts';
import { processByAirFile } from '#lib/import/byair.ts';
import { processFlightyFile } from '#lib/import/flighty.ts';
import { processFR24File } from '#lib/import/fr24.ts';
import { processJetLogFile } from '#lib/import/jetlog.ts';
import { processJetLoversFile } from '#lib/import/jetlovers.ts';
import { processLogMyTripFile } from '#lib/import/logmytrip.ts';
import type { PlatformOptions, ProcessResult } from '#lib/import/model.ts';
import { processMilesAndMoreFile } from '#lib/import/milesandmore.ts';
import { processOpenFlightsFile } from '#lib/import/openflights.ts';
import { type PlatformValue } from '#lib/import/platforms.ts';
import { processTripItFile } from '#lib/import/tripit.ts';
import { readFile } from '#lib/utils/index.ts';

type Processor = (
  content: string,
  options: PlatformOptions,
) => Promise<ProcessResult>;

/** A source with its own format. Any other CSV file goes through `csv/`. */
export type AppPlatform = Exclude<PlatformValue, 'csv'>;

const processors: Record<AppPlatform, Processor> = {
  airtrail: processAirTrailFile,
  jetlog: processJetLogFile,
  fr24: processFR24File,
  aita: processAITAFile,
  tripit: processTripItFile,
  flighty: processFlightyFile,
  byair: processByAirFile,
  jetlovers: processJetLoversFile,
  openflights: processOpenFlightsFile,
  milesandmore: processMilesAndMoreFile,
  logmytrip: processLogMyTripFile,
};

export const processFile = async (
  file: File,
  platform: AppPlatform,
  options: PlatformOptions,
): Promise<ProcessResult> => {
  const content = await readFile(file);
  const handler = processors[platform];
  if (!handler) throw new Error('Unknown platform');
  return handler(content, options);
};
