// Local recovery after unpacking the owner's encrypted rehearsal. No network requests.
import {readFile,writeFile} from 'node:fs/promises';
import {openFilm} from '../public/film/package.js';

const local = name => new URL('../private/' + name,import.meta.url);
export async function restoreFilm(){
  const ticket = await readFile(local('film-ticket.mogg'));
  const buffers = await openFilm(ticket,name => readFile(new URL('../public/film/' + name,import.meta.url)));
  await writeFile(local('finale.mp4'),Buffer.concat(buffers.map(b=>Buffer.from(b))),{flag:'wx',mode:0o600});
}
