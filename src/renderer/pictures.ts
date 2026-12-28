// Pictures in the window: they are read, drawn anew when somebody else does not know their kind, and
// remembered for as long as a text needs them.
import type { FoxyApi } from '../shared/api';
import { isPicture, measure, typeOf, wayUp, type Size } from './formats/pictures';
import { pictureKind } from './formats/wordml';

/** A picture that can be put into a document of any kind. */
export interface Picture extends Size {
  data: Uint8Array;
  /** What it shows, in words. To begin with, that is what the file was called. */
  label: string;
}

const blobOf = (data: Uint8Array): Blob => new Blob([data as Uint8Array<ArrayBuffer>], { type: typeOf(data) ?? 'image/png' });

/** Loads it as the window would show it, or gives nothing when it cannot. */
async function shown(data: Uint8Array): Promise<HTMLImageElement | undefined> {
  const image = new Image();
  image.src = URL.createObjectURL(blobOf(data));
  try {
    await image.decode();
    return image;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

/** The same picture as PNG, or as JPEG when it is a photograph, unless it has to be PNG. One that is only lines is drawn large enough to be printed. */
export async function redrawn(data: Uint8Array, exact = false): Promise<(Size & { data: Uint8Array }) | undefined> {
  const image = await shown(data);
  const [across, down] = [image?.naturalWidth || 600, image?.naturalHeight || 450];
  if (!image) return undefined;
  const times = typeOf(data) === 'image/svg+xml' ? Math.max(1, Math.min(4, 2400 / Math.max(across, down))) : 1;
  const canvas = new OffscreenCanvas(Math.round(across * times), Math.round(down * times));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob(pictureKind(data) === 'jpeg' && !exact ? { type: 'image/jpeg', quality: 0.93 } : { type: 'image/png' });
  return { data: new Uint8Array(await blob.arrayBuffer()), width: across * 0.75, height: down * 0.75 };
}

export const asPng = async (data: Uint8Array): Promise<Uint8Array> => (pictureKind(data) === 'png' ? data : ((await redrawn(data, true))?.data ?? data));

/** What has been read from a file, as something that Word can show and that is the right way up. */
export async function pictureFrom(data: Uint8Array, name = ''): Promise<Picture | undefined> {
  const label = name.replace(/\.[^.]+$/, '');
  const size = measure(data);
  if (size && pictureKind(data) && wayUp(data) === 1) return (await shown(data)) && { data, label, width: size.width, height: size.height };
  const drawn = await redrawn(data);
  return drawn && { ...drawn, ...(size && { width: size.width, height: size.height }), label };
}

/** One in a text that only says where it is. The window shows it as it is, and `data` is something that Word can show too. */
export interface Seen extends Size {
  src: string;
  data: Uint8Array;
  /** Where it is, with the ending that LaTeX can do without. */
  address?: string;
}
/** Those that a text without form shows. They are read once, and again when their files have changed. */
export class Album {
  private readonly known = new Map<string, { seen?: Seen; modified?: number }>();
  constructor(private readonly api: Pick<FoxyApi, 'find' | 'modified' | 'resolve'>, private readonly arrived: () => void) {}

  /** Where it is, seen from the text. Nothing, when it is somewhere else than on this computer, or not a picture. */
  private pathOf(address: string, from: string | undefined): string | undefined {
    if (/^(?!file:)[a-z][a-z0-9+.-]+:/i.test(address)) return undefined;
    let path = address.replace(/[?#].*$/, '');
    try {
      path = decodeURIComponent(/^file:/i.test(path) ? new URL(path).pathname : path);
    } catch {
      // It has a % that means nothing.
    }
    // Two of them begin the name of another computer, and a text from somebody else is not to make this one go there.
    if (/^\s*[\\/]{2}/.test(path)) return undefined;
    if (!isPicture(path) || (!from && !/^(?:[/~]|[a-z]:)/i.test(path))) return undefined;
    return this.api.resolve(path, from);
  }

  /** The picture, if it is there. It is asked for again when it has arrived. */
  see(address: string, from: string | undefined): Seen | undefined {
    const path = this.pathOf(address, from);
    if (!path) return undefined;
    const known = this.known.get(path);
    if (!known) void this.read(path).then((found) => found && this.arrived());
    return known?.seen;
  }

  private async read(path: string): Promise<boolean> {
    const before = this.known.get(path) ?? {};
    this.known.set(path, before);
    const modified = await this.api.modified(path);
    if (modified !== undefined && modified === before.modified) return false;
    const file = modified === undefined ? undefined : await this.api.find(path);
    if (!file) {
      this.known.set(path, {});
      return !!before.seen;
    }
    const picture = await pictureFrom(file.bytes);
    if (before.seen) URL.revokeObjectURL(before.seen.src);
    this.known.set(path, { modified: file.modified, seen: picture && { data: picture.data, width: picture.width, height: picture.height, src: URL.createObjectURL(blobOf(file.bytes)) } });
    return true;
  }

  /** Nobody wants any of them any more. */
  clear(): void {
    for (const { seen } of this.known.values()) if (seen) URL.revokeObjectURL(seen.src);
    this.known.clear();
  }

  /** Somebody may have been in another program and changed them. */
  async again(): Promise<void> {
    const news = await Promise.all([...this.known.keys()].map((path) => this.read(path)));
    if (news.some(Boolean)) this.arrived();
  }

  /** All of these, for a document that is to have them in it. In LaTeX a name often has no ending. */
  async gather(addresses: Iterable<string>, from: string | undefined): Promise<(address: string) => Seen | undefined> {
    const found = new Map<string, Seen>();
    await Promise.all([...new Set(addresses)].map(async (address) => {
      for (const ending of /\.\w+$/.test(address) ? [''] : ['.png', '.jpg', '.jpeg']) {
        const path = this.pathOf(address + ending, from);
        if (path) await this.read(path);
        const seen = path && this.known.get(path)?.seen;
        if (seen) return void found.set(address, { ...seen, address: address + ending });
      }
    }));
    return (address) => found.get(address);
  }
}
