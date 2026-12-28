import path from 'node:path';
import {requireValue} from './session.mjs';

export function checkLocal(value,windows=process.platform==='win32') {
  requireValue(typeof value==='string'&&value.trim()&&!value.includes('\0')&&!/^[a-z][\w+.-]*:\/\//iu.test(value),
    'path','Use an explicit local file path.');
  if (!windows) return;
  const tail=value.replace(/^[A-Za-z]:(?=[\\/])/u,'');
  const devices=/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu;
  requireValue(!/^[\\/]{2}/u.test(value)&&!tail.includes(':')&&!tail.split(/[\\/]/u).some(s=>devices.test(s)),
    'path','Use a local Windows file, excluding network, drive-relative, device and stream paths.');
}

export function inDirectory(base,target,paths=path) {
  const rel=paths.relative(base,target);
  return rel!=='..'&&!rel.startsWith('..'+paths.sep)&&!paths.isAbsolute(rel);
}
