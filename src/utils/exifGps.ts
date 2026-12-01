import { GpsCoordinates } from '../types/disaster';

/**
 * Pure TypeScript EXIF APP1 GPS parser for JPEG images.
 * Reads embedded GPSLatitude / GPSLongitude if present; returns null when absent.
 * Never fabricates or approximates coordinates.
 */
export async function extractExifGpsFromFile(file: File): Promise<GpsCoordinates | null> {
  try {
    if (!file.type.includes('jpeg') && !file.type.includes('jpg') && !/\.jpe?g$/i.test(file.name)) {
      return null;
    }

    const slice = file.slice(0, 262144); // First 256 KB covers standard EXIF headers
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);

    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;

      if (marker === 0xffe1) {
        const segmentLength = view.getUint16(offset, false);
        const exifHeaderOffset = offset + 2;
        if (
          exifHeaderOffset + 6 <= view.byteLength &&
          getAscii(view, exifHeaderOffset, 4) === 'Exif'
        ) {
          const tiffStart = exifHeaderOffset + 6;
          return parseTiffGps(view, tiffStart);
        }
        offset += segmentLength;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        if (offset + 2 > view.byteLength) break;
        const size = view.getUint16(offset, false);
        offset += size;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function getAscii(view: DataView, start: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    if (start + i >= view.byteLength) break;
    const code = view.getUint8(start + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function parseTiffGps(view: DataView, tiffStart: number): GpsCoordinates | null {
  if (tiffStart + 8 > view.byteLength) return null;
  const endianTag = getAscii(view, tiffStart, 2);
  const littleEndian = endianTag === 'II';
  if (!littleEndian && endianTag !== 'MM') return null;

  const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Start = tiffStart + firstIfdOffset;
  if (ifd0Start + 2 > view.byteLength) return null;

  const entryCount = view.getUint16(ifd0Start, littleEndian);
  let gpsIfdPointer: number | null = null;

  for (let i = 0; i < entryCount; i++) {
    const entryOffset = ifd0Start + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    if (tag === 0x8825) {
      gpsIfdPointer = view.getUint32(entryOffset + 8, littleEndian);
      break;
    }
  }

  if (gpsIfdPointer === null) return null;

  const gpsIfdStart = tiffStart + gpsIfdPointer;
  if (gpsIfdStart + 2 > view.byteLength) return null;

  const gpsCount = view.getUint16(gpsIfdStart, littleEndian);
  let latRef = 'N';
  let lngRef = 'E';
  let latValues: [number, number, number] | null = null;
  let lngValues: [number, number, number] | null = null;

  for (let i = 0; i < gpsCount; i++) {
    const entryOffset = gpsIfdStart + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    const type = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);
    const valueOffsetField = entryOffset + 8;

    if (tag === 1 && type === 2) {
      latRef = String.fromCharCode(view.getUint8(valueOffsetField)).toUpperCase();
    } else if (tag === 3 && type === 2) {
      lngRef = String.fromCharCode(view.getUint8(valueOffsetField)).toUpperCase();
    } else if (tag === 2 && type === 5 && count === 3) {
      const valOffset = tiffStart + view.getUint32(valueOffsetField, littleEndian);
      latValues = readRationalTriplet(view, valOffset, littleEndian);
    } else if (tag === 4 && type === 5 && count === 3) {
      const valOffset = tiffStart + view.getUint32(valueOffsetField, littleEndian);
      lngValues = readRationalTriplet(view, valOffset, littleEndian);
    }
  }

  if (!latValues || !lngValues) return null;

  let lat = dmsToDecimal(latValues);
  let lng = dmsToDecimal(lngValues);

  if (latRef === 'S') lat = -Math.abs(lat);
  if (lngRef === 'W') lng = -Math.abs(lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function readRationalTriplet(
  view: DataView,
  offset: number,
  littleEndian: boolean
): [number, number, number] | null {
  if (offset + 24 > view.byteLength) return null;
  const parts: number[] = [];
  for (let i = 0; i < 3; i++) {
    const num = view.getUint32(offset + i * 8, littleEndian);
    const den = view.getUint32(offset + i * 8 + 4, littleEndian);
    if (den === 0) return null;
    parts.push(num / den);
  }
  return [parts[0], parts[1], parts[2]];
}

function dmsToDecimal([deg, min, sec]: [number, number, number]): number {
  return deg + min / 60 + sec / 3600;
}
