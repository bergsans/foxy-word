// pdf.js, which is only fetched when there is a PDF to look at.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { t } from '../shared/i18n';

export interface Pdf {
  file: PDFDocumentProxy;
  OPS: Record<string, number>;
  close: () => void;
}
const beside = (folder: string) => new URL(`./pdf/${folder}/`, document.baseURI).href;

/** The reading is done in a process of its own, so that a strange file cannot stop the window. */
export async function openPdf(bytes: Uint8Array): Promise<Pdf> {
  const [pdfjs, { default: worker }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({
    data: bytes.slice(), // It is given away to the other process.
    fontExtraProperties: true, enableXfa: false, verbosity: 0,
    standardFontDataUrl: beside('standard_fonts'), cMapUrl: beside('cmaps'), cMapPacked: true, iccUrl: beside('iccs'), wasmUrl: beside('wasm'),
  });
  try {
    return { file: await task.promise, OPS: pdfjs.OPS as unknown as Record<string, number>, close: () => void task.destroy() };
  } catch (error) {
    void task.destroy();
    throw new Error((error as Error).name === 'PasswordException' ? t('error.lockedPdf') : t('error.brokenPdf'));
  }
}

/** A part of a page as a picture of its own. The numbers are points from the top left corner. */
export async function cutOut({ file }: Pdf, number: number, box: { x: number; y: number; width: number; height: number }, scale = 3): Promise<Uint8Array | undefined> {
  const page = await file.getPage(number);
  const size = Math.min(scale, 3000 / Math.max(box.width, box.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(box.width * size)), Math.max(1, Math.round(box.height * size)));
  const viewport = page.getViewport({ scale: size, offsetX: -box.x * size, offsetY: -box.y * size });
  await page.render({ canvas: null, canvasContext: canvas.getContext('2d') as unknown as CanvasRenderingContext2D, viewport }).promise;
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
