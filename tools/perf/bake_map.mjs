// Both browser and offline bakes select the same allowlisted geometry.
import { MAPS } from '../../src/world/Maps.js';

const arg = process.argv.indexOf('--map');
export const map = arg === -1 ? 'depot' : process.argv[arg + 1];
if (!Object.hasOwn(MAPS, map)) throw new Error('Choose --map ' + Object.keys(MAPS).join('|'));
export const stem = map === 'depot' ? 'level' : map;
