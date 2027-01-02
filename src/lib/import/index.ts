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
import type { AppSource } from '#lib/import/sources/sources.ts';
import { processTripItFile } from '#lib/import/tripit.ts';

type Processor = (
  content: string,
  options: PlatformOptions,
) => Promise<ProcessResult>;

const processors: Record<AppSource, Processor> = {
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

/** Reads the contents of a file as the export of `source`. */
export const processFile = (
  content: string,
  source: AppSource,
  options: PlatformOptions,
): Promise<ProcessResult> => processors[source](content, options);
