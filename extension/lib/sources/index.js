import modelsdev from './modelsdev.js';
import openrouter from './openrouter.js';
import orank from './openrouter_rankings.js';
import huggingface from './huggingface.js';
import livebench from './livebench.js';
import epoch from './epoch.js';
import artificialanalysis from './artificialanalysis.js';
import lmarena from './lmarena.js';

export const SOURCES = [
  openrouter,
  orank,
  modelsdev,
  huggingface,
  livebench,
  epoch,
  artificialanalysis,
  lmarena
];

export const SOURCE_MAP = Object.fromEntries(SOURCES.map(s => [s.id, s]));

export function getSource(id) {
  return SOURCE_MAP[id] || null;
}
